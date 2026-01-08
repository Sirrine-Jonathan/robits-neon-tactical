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
const gameEngine_1 = require("./gameEngine");
const geminiService_1 = require("../../services/geminiService");
const types_1 = require("../../types");
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = (0, serverless_1.neon)(process.env.NETLIFY_DATABASE_URL);
const db = (0, neon_http_1.drizzle)(sql, { schema });
const JWT_SECRET = process.env.JWT_SECRET;
const PLAYER_MAX_COMMANDS = 7;
const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Missing token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const token = authHeader.split(" ")[1];
    let userId;
    try {
        if (!JWT_SECRET)
            throw new Error("JWT Secret missing");
        const decoded = jsonwebtoken_1.default.verify(token, JWT_SECRET);
        userId = decoded.userId;
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const { gameId, turnNumber, moves } = JSON.parse(event.body || "{}");
        if (!gameId || turnNumber === undefined || !Array.isArray(moves)) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Game ID, turn number, and moves array are required." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const gamePlayer = (await db.select().from(schema.gamePlayers).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId), (0, drizzle_orm_1.eq)(schema.gamePlayers.userId, userId))).limit(1))[0];
        if (!gamePlayer) {
            return {
                statusCode: 403,
                body: JSON.stringify({ message: "Forbidden. You are not a player in this game." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const game = (await db.select().from(schema.games).where((0, drizzle_orm_1.eq)(schema.games.gameId, gameId)).limit(1))[0];
        if (!game) {
            return { statusCode: 400, body: JSON.stringify({ message: "Game does not exist." }) };
        }
        if (game.status !== 'active' && !(game.status === 'waiting' && turnNumber === 1)) {
            return { statusCode: 400, body: JSON.stringify({ message: `Game is not active.` }) };
        }
        if (game.currentTurn !== turnNumber) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: `Moves can only be submitted for turn ${game.currentTurn}.` }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
        const now = new Date();
        const isTimeout = (now.getTime() - new Date(game.lastTurnAt).getTime()) > TWENTY_FOUR_HOURS;
        const existingMoves = await db.select().from(schema.gameMoves).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gameMoves.gameId, gameId), (0, drizzle_orm_1.eq)(schema.gameMoves.playerId, gamePlayer.id), (0, drizzle_orm_1.eq)(schema.gameMoves.turnNumber, turnNumber)));
        if (!isTimeout) {
            if (moves.length > PLAYER_MAX_COMMANDS) {
                return { statusCode: 400, body: JSON.stringify({ message: `Max ${PLAYER_MAX_COMMANDS} commands.` }) };
            }
            if (existingMoves.length > 0) {
                return { statusCode: 409, body: JSON.stringify({ message: "Moves already locked for this turn." }) };
            }
            else {
                await db.insert(schema.gameMoves).values({
                    gameId, playerId: gamePlayer.id, turnNumber,
                    moves: JSON.stringify(moves), lockedAt: new Date(),
                });
            }
        }
        const allPlayers = await db.select().from(schema.gamePlayers).where((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId));
        // --- SINGLEPLAYER AI LOGIC ---
        if (game.isSingleplayer) {
            const bots = allPlayers.filter(p => p.userId === null);
            const gameSettings = JSON.parse(game.settings);
            // Construct a pseudo-battle state for the AI service
            const robots = allPlayers.map(p => ({
                ...JSON.parse(p.robotState),
                id: p.id.toString()
            }));
            for (const bot of bots) {
                // Only generate moves if they don't already exist for this turn (to prevent duplicates on retry)
                const botMoves = await db.select().from(schema.gameMoves).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gameMoves.playerId, bot.id), (0, drizzle_orm_1.eq)(schema.gameMoves.turnNumber, turnNumber)));
                if (botMoves.length === 0) {
                    const res = await (0, geminiService_1.getEnemyMove)({
                        gridSize: gameSettings.gridSize,
                        playerRobot: robots.find(r => r.id === gamePlayer.id.toString()),
                        enemies: robots, // Include all robots so bot can find itself
                        walls: gameSettings.walls,
                        coins: gameSettings.coins,
                        hazards: gameSettings.hazards,
                        turnCount: game.currentTurn,
                        phase: 'PROGRAMMING',
                        turn: types_1.Team.PLAYER,
                        isThinking: false,
                        isTest: gameSettings.isTest
                    }, bot.id.toString());
                    await db.insert(schema.gameMoves).values({
                        gameId,
                        playerId: bot.id,
                        turnNumber,
                        moves: JSON.stringify(res.commands.map(c => ({ id: Math.random().toString(36), type: c }))),
                        lockedAt: new Date()
                    });
                }
            }
        }
        // ------------------------------
        const submittedMoves = await db.select().from(schema.gameMoves).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gameMoves.gameId, gameId), (0, drizzle_orm_1.eq)(schema.gameMoves.turnNumber, turnNumber)));
        console.log(`[LOCK ${gameId} T${turnNumber}] Slot ${gamePlayer.team} submitted. Total: ${submittedMoves.length}/${allPlayers.length}`);
        let turnExecuted = false;
        if (submittedMoves.length === allPlayers.length || isTimeout) {
            console.log(`[LOCK ${gameId} T${turnNumber}] All slots locked. Processing...`);
            turnExecuted = await (0, gameEngine_1.processTurnExecution)(db, gameId, turnNumber, allPlayers, submittedMoves);
            if (turnExecuted) {
                const notificationValues = allPlayers
                    .filter(p => p.userId !== null)
                    .map(p => ({
                    userId: p.userId,
                    type: "turn_execution",
                    title: "Turn Executed",
                    message: `Turn ${turnNumber} for Game #${gameId} has been executed. View the results now.`,
                    payload: JSON.stringify({ gameId, turnNumber }),
                }));
                if (notificationValues.length > 0) {
                    await db.insert(schema.notifications).values(notificationValues);
                }
            }
        }
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "Request processed successfully.",
                gameId,
                turnNumber,
                turnExecuted,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Submit moves error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({ message: "Internal Server Error", error: error.message }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
