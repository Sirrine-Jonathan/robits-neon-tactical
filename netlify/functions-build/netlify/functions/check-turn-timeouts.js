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
const functions_1 = require("@netlify/functions");
const neon_http_1 = require("drizzle-orm/neon-http");
const serverless_1 = require("@neondatabase/serverless");
const schema = __importStar(require("../../db/schema"));
const drizzle_orm_1 = require("drizzle-orm");
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = (0, serverless_1.neon)(process.env.NETLIFY_DATABASE_URL);
const db = (0, neon_http_1.drizzle)(sql, { schema });
// Run every hour
exports.handler = (0, functions_1.schedule)("@hourly", async (event) => {
    console.log("Running turn timeout check...");
    try {
        const now = new Date();
        const activeGames = await db.query.games.findMany({
            where: (0, drizzle_orm_1.eq)(schema.games.status, "active"),
        });
        const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
        const REMINDER_THRESHOLD = 21 * 60 * 60 * 1000; // 21 hours (3 hours left)
        for (const game of activeGames) {
            const elapsed = now.getTime() - new Date(game.lastTurnAt).getTime();
            // Check if we are in the "reminder window" (between 21h and 24h)
            // Or if it's overtime, we might want to remind too? 
            // Requirement says: "if there is only 3 hours left".
            if (elapsed >= REMINDER_THRESHOLD && elapsed < TWENTY_FOUR_HOURS) {
                // Find players who haven't moved
                const gamePlayers = await db.query.gamePlayers.findMany({
                    where: (0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, game.gameId))
                });
                const humanPlayers = gamePlayers.filter(p => p.userId !== null);
                if (humanPlayers.length === 0)
                    continue;
                const submittedMoves = await db.query.gameMoves.findMany({
                    where: (0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gameMoves.gameId, game.gameId), (0, drizzle_orm_1.eq)(schema.gameMoves.turnNumber, game.currentTurn))
                });
                const submittedPlayerIds = submittedMoves.map(m => m.playerId);
                const pendingPlayers = humanPlayers.filter(p => !submittedPlayerIds.includes(p.id));
                for (const player of pendingPlayers) {
                    // Check if reminder already sent for this turn
                    // We use a LIKE query on payload for simplicity, assuming standard formatting
                    // Payload: {"gameId":123,"turnNumber":5}
                    const existingNotification = await db.query.notifications.findFirst({
                        where: (0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.notifications.userId, player.userId), (0, drizzle_orm_1.eq)(schema.notifications.type, "move_reminder"), (0, drizzle_orm_1.like)(schema.notifications.payload, `%"gameId":${game.gameId}%"turnNumber":${game.currentTurn}%`))
                    });
                    if (!existingNotification) {
                        await db.insert(schema.notifications).values({
                            userId: player.userId,
                            type: "move_reminder",
                            title: "Action Required",
                            message: `Only 3 hours remaining to submit moves for Game #${game.gameId}, Turn ${game.currentTurn}.`,
                            payload: JSON.stringify({ gameId: game.gameId, turnNumber: game.currentTurn }),
                        });
                        console.log(`Sent reminder to User ${player.userId} for Game ${game.gameId}`);
                    }
                }
            }
        }
        return {
            statusCode: 200,
        };
    }
    catch (error) {
        console.error("Check turn timeouts error:", error);
        return {
            statusCode: 500,
        };
    }
});
