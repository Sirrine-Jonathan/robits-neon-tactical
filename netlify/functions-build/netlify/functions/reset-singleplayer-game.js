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
const types_1 = require("../../src/types");
const nameGenerator_1 = require("./utils/nameGenerator");
const db_1 = require("./utils/db");
const specials_1 = require("../../src/game/specials");
const handler = async (event) => {
    if (event.httpMethod !== "POST") {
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
        // Find the existing active arcade game to "reset" (or cancel and create new)
        const existingGame = (await db.select().from(schema.games).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.games.ownerId, userId), (0, drizzle_orm_1.eq)(schema.games.isSingleplayer, true), (0, drizzle_orm_1.eq)(schema.games.status, 'active'))).limit(1))[0];
        const isTest = event.queryStringParameters?.test === "true";
        console.log(`[ARCADE] Resetting session for User ${userId}. Test: ${isTest}`);
        // If existing game found, terminate it (or delete it to save space, but cancelling is safer for history)
        // Actually, 'reset' usually implies wiping clean.
        if (existingGame) {
            const gameId = existingGame.gameId;
            await db.delete(schema.turnResults).where((0, drizzle_orm_1.eq)(schema.turnResults.gameId, gameId));
            await db.delete(schema.gameMoves).where((0, drizzle_orm_1.eq)(schema.gameMoves.gameId, gameId));
            await db.delete(schema.gamePlayers).where((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId));
            await db.delete(schema.games).where((0, drizzle_orm_1.eq)(schema.games.gameId, gameId));
        }
        // 2. Re-initialize immediately
        const { walls, coins, hazards } = (0, boardGenerator_1.generateBoardElements)(isTest);
        const boardSettings = {
            gridSize: constants_1.GRID_SIZE,
            walls,
            coins,
            hazards,
            isTest,
            specialMoves: (0, specials_1.normalizeSpecialMoves)(event.queryStringParameters?.specialMoves)
        };
        const name = (0, nameGenerator_1.generateGameName)();
        const newGame = await db.insert(schema.games).values({
            status: 'active',
            isSingleplayer: true,
            ownerId: userId,
            currentTurn: 1,
            settings: JSON.stringify(boardSettings),
            name: `${name} (Arcade)`
        }).returning();
        const gameId = newGame[0].gameId;
        const startPositions = (0, boardGenerator_1.getArenaStartPositions)(constants_1.GRID_SIZE, 4);
        const initialRobotState = {
            id: `player-${userId}`, team: types_1.Team.PLAYER, name: username,
            position: startPositions[0], facing: (0, boardGenerator_1.getFacingTowardCenter)(startPositions[0], constants_1.GRID_SIZE),
            maxHp: 100, currentHp: 100, coins: 0, color: "cyan", skipCommandFlag: false
        };
        await db.insert(schema.gamePlayers).values({
            gameId: gameId, userId, team: "PLAYER_1",
            robotState: JSON.stringify(initialRobotState)
        });
        const botConfigs = [
            { name: "SIGMA", color: "fuchsia" },
            { name: "OMEGA", color: "orange" },
            { name: "DELTA", color: "purple" }
        ].map((config, index) => ({
            ...config,
            pos: startPositions[index + 1],
            facing: (0, boardGenerator_1.getFacingTowardCenter)(startPositions[index + 1], constants_1.GRID_SIZE),
        }));
        for (let i = 0; i < botConfigs.length; i++) {
            const config = botConfigs[i];
            const botState = {
                id: `bot-${i}`, team: types_1.Team.ENEMY, name: config.name,
                position: config.pos, facing: config.facing,
                maxHp: 100, currentHp: 100, coins: 0, color: config.color, skipCommandFlag: false
            };
            await db.insert(schema.gamePlayers).values({
                gameId: gameId, userId: null, team: `BOT_${i + 1}`,
                robotState: JSON.stringify(botState)
            });
        }
        return {
            statusCode: 200,
            body: JSON.stringify({ message: "Arcade session reset successfully.", gameId: gameId }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Reset arcade error:", error);
        return { statusCode: 500, body: error.message };
    }
};
exports.handler = handler;
