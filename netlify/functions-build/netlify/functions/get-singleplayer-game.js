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
const constants_1 = require("../../constants");
const types_1 = require("../../types");
const nameGenerator_1 = require("./utils/nameGenerator");
const db_1 = require("./utils/db");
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
            const { walls, coins, hazards } = (0, boardGenerator_1.generateBoardElements)(isTest);
            const boardSettings = { gridSize: constants_1.GRID_SIZE, walls, coins, hazards, isTest };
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
            const initialRobotState = {
                id: `player-${userId}`,
                team: types_1.Team.PLAYER,
                name: username,
                position: { x: 0, y: 0 },
                facing: types_1.Direction.SOUTH,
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
            const botConfigs = [
                { name: "SIGMA", pos: { x: constants_1.GRID_SIZE - 1, y: 0 }, color: "fuchsia", facing: types_1.Direction.SOUTH },
                { name: "OMEGA", pos: { x: 0, y: constants_1.GRID_SIZE - 1 }, color: "orange", facing: types_1.Direction.NORTH },
                { name: "DELTA", pos: { x: constants_1.GRID_SIZE - 1, y: constants_1.GRID_SIZE - 1 }, color: "purple", facing: types_1.Direction.NORTH },
                { name: "ALPHA", pos: { x: Math.floor(constants_1.GRID_SIZE / 2) - 1, y: 0 }, color: "lime", facing: types_1.Direction.SOUTH },
                { name: "BETA", pos: { x: Math.floor(constants_1.GRID_SIZE / 2), y: constants_1.GRID_SIZE - 1 }, color: "yellow", facing: types_1.Direction.NORTH },
                { name: "GAMMA", pos: { x: 0, y: Math.floor(constants_1.GRID_SIZE / 2) - 1 }, color: "rose", facing: types_1.Direction.EAST },
                { name: "ZETA", pos: { x: constants_1.GRID_SIZE - 1, y: Math.floor(constants_1.GRID_SIZE / 2) }, color: "sky", facing: types_1.Direction.WEST },
                { name: "ETA", pos: { x: 2, y: 0 }, color: "amber", facing: types_1.Direction.SOUTH },
                { name: "THETA", pos: { x: constants_1.GRID_SIZE - 3, y: constants_1.GRID_SIZE - 1 }, color: "emerald", facing: types_1.Direction.NORTH }
            ];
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
