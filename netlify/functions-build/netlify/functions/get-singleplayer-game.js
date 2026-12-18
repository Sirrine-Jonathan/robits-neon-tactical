"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.handler = void 0;
const schema = __importStar(require("../../db/schema"));
const drizzle_orm_1 = require("drizzle-orm");
const auth_1 = require("./utils/auth");
const boardGenerator_1 = require("../../src/game/boardGenerator");
const utils_1 = require("../../src/game/utils");
const types_1 = require("../../src/types");
const nameGenerator_1 = require("./utils/nameGenerator");
const db_1 = require("./utils/db");
const specials_1 = require("../../src/game/specials");
const handler = async (event) => {
    if (event.httpMethod !== "GET") {
        return { statusCode: 405, body: "Method Not Allowed" };
    }
    const authHeader = event.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return { statusCode: 401, body: "Unauthorized" };
    }
    const token = authHeader.split(" ")[1];
    let userId;
    let username;
    try {
        const decoded = await (0, auth_1.verifyNeonToken)(token);
        userId = decoded.userId;
        username = decoded.name || decoded.email?.split('@')[0] || "Unknown";
    }
    catch (error) {
        return { statusCode: 401, body: "Invalid token" };
    }
    try {
        const db = (0, db_1.getDbClient)();
        const isTest = event.queryStringParameters?.test === "true";
        const checkOnly = event.queryStringParameters?.checkOnly === "true";
        const forceNew = event.queryStringParameters?.forceNew === "true";
        // Find existing active arcade game
        let game = (await db.select().from(schema.games).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.games.ownerId, userId), (0, drizzle_orm_1.eq)(schema.games.isSingleplayer, true), (0, drizzle_orm_1.eq)(schema.games.status, 'active'))).limit(1))[0];
        if (forceNew && game) {
            console.log(`[ARCADE] Force-terminating existing session ${game.gameId} for User ${userId}`);
            await db.update(schema.games).set({
                status: 'terminated',
                updatedAt: new Date()
            }).where((0, drizzle_orm_1.eq)(schema.games.gameId, game.gameId));
            game = undefined; // Force creation logic to run
        }
        if (checkOnly) {
            if (!game) {
                return {
                    statusCode: 200,
                    body: JSON.stringify({ exists: false }),
                    headers: { "Content-Type": "application/json" },
                };
            }
            const players = await db.select().from(schema.gamePlayers).where((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, game.gameId));
            const botStats = players
                .filter(p => p.team.startsWith("BOT_"))
                .map(p => {
                const state = JSON.parse(p.robotState);
                return { name: state.name, coins: state.coins };
            });
            return {
                statusCode: 200,
                body: JSON.stringify({
                    exists: true,
                    gameId: game.gameId,
                    turn: game.currentTurn,
                    botCount: botStats.length,
                    botStats
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        if (!game) {
            console.log(`[ARCADE] Initializing new session for User ${userId}`);
            const botCountParam = event.queryStringParameters?.botCount;
            const requestedBotCount = botCountParam ? parseInt(botCountParam) : 3;
            const botCount = Math.min(Math.max(requestedBotCount, 1), 9);
            const requestedGridSize = Number.parseInt(event.queryStringParameters?.gridSize || "", 10);
            const gridSize = Number.isFinite(requestedGridSize)
                ? Math.min(20, Math.max(4, Math.round(requestedGridSize / 2) * 2))
                : utils_1.GRID_SIZE;
            const coinsToWinParam = event.queryStringParameters?.coinsToWin;
            const requestedCoinsToWin = Number.parseInt(coinsToWinParam || "", 10);
            const coinsToWin = Number.isFinite(requestedCoinsToWin)
                ? Math.min(50, Math.max(1, requestedCoinsToWin))
                : utils_1.COINS_TO_WIN;
            const enabledHazardsParam = event.queryStringParameters?.enabledHazards;
            const enabledHazards = enabledHazardsParam === undefined
                ? undefined
                : enabledHazardsParam.split(",").filter(Boolean);
            const turnSequencing = "INTERLEAVED";
            const { walls, coins, hazards } = (0, boardGenerator_1.generateBoardElements)(isTest, gridSize, enabledHazards);
            const boardSettings = { gridSize, walls, coins, hazards, isTest, coinsToWin, enabledHazards, turnSequencing, specialMoves: (0, specials_1.normalizeSpecialMoves)(event.queryStringParameters?.specialMoves) };
            // Create new game
            const name = (0, nameGenerator_1.generateGameName)(); // or specific arcade name
            const newGame = await db.insert(schema.games).values({
                status: 'active',
                isSingleplayer: true,
                ownerId: userId,
                currentTurn: 1,
                settings: JSON.stringify(boardSettings),
                name: `${name} (Arcade)`
            }).returning();
            game = newGame[0];
            const gameId = game.gameId;
            // Add Player 1
            const playerStart = (0, boardGenerator_1.getArenaStartPositions)(gridSize)[0];
            const initialRobotState = {
                id: `player-${userId}`,
                team: types_1.Team.PLAYER,
                name: username,
                position: playerStart,
                facing: (0, boardGenerator_1.getFacingTowardCenter)(playerStart, gridSize),
                maxHp: 100,
                currentHp: 100,
                coins: 0,
                color: "cyan",
                skipCommandFlag: false
            };
            await db.insert(schema.gamePlayers).values({
                gameId: gameId,
                userId,
                team: "PLAYER_1",
                robotState: JSON.stringify(initialRobotState)
            });
            // Add AI Bots
            const botStarts = (0, boardGenerator_1.getBotStartPositions)(gridSize);
            const botConfigs = utils_1.BOT_CONFIGS.map((config, i) => ({
                ...config,
                pos: botStarts[i],
                facing: (0, boardGenerator_1.getFacingTowardCenter)(botStarts[i], gridSize)
            }));
            for (let i = 0; i < botCount; i++) {
                const config = botConfigs[i];
                const botState = {
                    id: `bot-${i}`,
                    team: types_1.Team.ENEMY,
                    name: config.name,
                    position: config.pos,
                    facing: config.facing,
                    maxHp: 100,
                    currentHp: 100,
                    coins: 0,
                    color: config.color,
                    skipCommandFlag: false
                };
                await db.insert(schema.gamePlayers).values({
                    gameId: gameId, userId: null, team: `BOT_${i + 1}`,
                    robotState: JSON.stringify(botState)
                });
            }
        }
        return {
            statusCode: 200,
            body: JSON.stringify({ gameId: game.gameId }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Get arcade game error:", error);
        return { statusCode: 500, body: error.message };
    }
};
exports.handler = handler;
