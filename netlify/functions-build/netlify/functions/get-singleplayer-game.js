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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.handler = void 0;
const neon_http_1 = require("drizzle-orm/neon-http");
const serverless_1 = require("@neondatabase/serverless");
const schema = __importStar(require("../../db/schema"));
const drizzle_orm_1 = require("drizzle-orm");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const boardGenerator_1 = require("../../src/game/boardGenerator");
const constants_1 = require("../../constants");
const types_1 = require("../../types");
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = (0, serverless_1.neon)(process.env.NETLIFY_DATABASE_URL);
const db = (0, neon_http_1.drizzle)(sql, { schema });
const JWT_SECRET = process.env.JWT_SECRET;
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
        if (!JWT_SECRET)
            throw new Error("JWT Secret missing");
        const decoded = jsonwebtoken_1.default.verify(token, JWT_SECRET);
        userId = decoded.userId;
        username = decoded.username;
    }
    catch (error) {
        return { statusCode: 401, body: "Invalid token" };
    }
    try {
        const arcadeGameId = userId * -1;
        let game = (await db.select().from(schema.games).where((0, drizzle_orm_1.eq)(schema.games.gameId, arcadeGameId)).limit(1))[0];
        if (!game) {
            console.log(`[ARCADE] Initializing first-time session for User ${userId} with ID ${arcadeGameId}`);
            const isTest = event.queryStringParameters?.test === "true";
            const { walls, coins, hazards } = (0, boardGenerator_1.generateBoardElements)(isTest);
            const boardSettings = { gridSize: constants_1.GRID_SIZE, walls, coins, hazards, isTest };
            // Create the unique arcade row
            await db.insert(schema.games).values({
                gameId: arcadeGameId,
                status: 'active',
                isSingleplayer: true,
                ownerId: userId,
                currentTurn: 1,
                settings: JSON.stringify(boardSettings)
            });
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
                gameId: arcadeGameId,
                userId,
                team: "PLAYER_1",
                robotState: JSON.stringify(initialRobotState)
            });
            // Add 3 AI Bots
            const botConfigs = [
                { name: "SIGMA", pos: { x: constants_1.GRID_SIZE - 1, y: 0 }, color: "fuchsia", facing: types_1.Direction.SOUTH },
                { name: "OMEGA", pos: { x: 0, y: constants_1.GRID_SIZE - 1 }, color: "orange", facing: types_1.Direction.NORTH },
                { name: "DELTA", pos: { x: constants_1.GRID_SIZE - 1, y: constants_1.GRID_SIZE - 1 }, color: "purple", facing: types_1.Direction.NORTH }
            ];
            for (let i = 0; i < botConfigs.length; i++) {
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
                    gameId: arcadeGameId, userId: null, team: `BOT_${i + 1}`,
                    robotState: JSON.stringify(botState)
                });
            }
        }
        return {
            statusCode: 200,
            body: JSON.stringify({ gameId: arcadeGameId }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Get arcade game error:", error);
        return { statusCode: 500, body: error.message };
    }
};
exports.handler = handler;
