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
const webhookDispatch_1 = require("./utils/webhookDispatch");
const schema = __importStar(require("../../db/schema"));
const drizzle_orm_1 = require("drizzle-orm");
const db_1 = require("./utils/db");
const turnDeadline_1 = require("./utils/turnDeadline");
const push_1 = require("./utils/push");
const presence_1 = require("./utils/presence");
// Run every hour
exports.handler = (0, functions_1.schedule)("@hourly", async (event) => {
    console.log("Running turn timeout check...");
    try {
        const db = (0, db_1.getDbClient)();
        const now = new Date();
        const activeGames = await db.query.games.findMany({
            where: (0, drizzle_orm_1.eq)(schema.games.status, "active"),
        });
        for (const game of activeGames) {
            // Reminder window: last 3 hours before the per-game deadline
            // (last quarter for short deadlines). See utils/turnDeadline.
            if ((0, turnDeadline_1.inReminderWindow)(game, now)) {
                const minutesLeft = Math.max(1, Math.round(((0, turnDeadline_1.turnDeadlineAt)(game).getTime() - now.getTime()) / 60000));
                const timeLeft = minutesLeft >= 90 ? `about ${Math.round(minutesLeft / 60)} hours` : `about ${minutesLeft} minutes`;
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
                    const priorReminders = await db.query.notifications.findMany({
                        where: (0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.notifications.userId, player.userId), (0, drizzle_orm_1.eq)(schema.notifications.type, "move_reminder"))
                    });
                    const existingNotification = priorReminders.find((n) => {
                        try {
                            const payload = JSON.parse(n.payload || "{}");
                            return payload.gameId === game.gameId && payload.turnNumber === game.currentTurn;
                        }
                        catch {
                            return false;
                        }
                    });
                    if (!existingNotification) {
                        const reminderNotification = {
                            userId: player.userId,
                            type: "move_reminder",
                            title: "Action Required",
                            message: `Only ${timeLeft} remaining to lock in your program for ${game.name || `Game #${game.gameId}`}, Turn ${game.currentTurn}. After the deadline your robit auto-STAYs.`,
                            payload: JSON.stringify({ gameId: game.gameId, turnNumber: game.currentTurn }),
                        };
                        await db.insert(schema.notifications).values(reminderNotification);
                        await (0, webhookDispatch_1.dispatchForNotifications)(db, [reminderNotification]);
                        console.log(`Sent reminder to User ${player.userId} for Game ${game.gameId}`);
                    }
                    // 1-hour deadline warning (push + in-app), once per turn.
                    // The hourly cron plus a 65-minute window guarantees a
                    // run lands inside the last hour without double-sending.
                    if (minutesLeft <= 65) {
                        const priorDeadline = await db.query.notifications.findMany({
                            where: (0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.notifications.userId, player.userId), (0, drizzle_orm_1.eq)(schema.notifications.type, "deadline_1h"))
                        });
                        const alreadyWarned = priorDeadline.some((n) => {
                            try {
                                const payload = JSON.parse(n.payload || "{}");
                                return payload.gameId === game.gameId && payload.turnNumber === game.currentTurn;
                            }
                            catch {
                                return false;
                            }
                        });
                        if (!alreadyWarned) {
                            await db.insert(schema.notifications).values({
                                userId: player.userId,
                                type: "deadline_1h",
                                title: "1 hour left",
                                message: `About 1 hour left to submit your move for ${game.name || `Game #${game.gameId}`}, Turn ${game.currentTurn}. After the deadline your robit auto-STAYs.`,
                                payload: JSON.stringify({ gameId: game.gameId, turnNumber: game.currentTurn }),
                            });
                            await (0, push_1.sendPushToUsers)(db, await (0, presence_1.withoutPresentViewers)(db, game.gameId, [player.userId]), "deadline", {
                                title: "1 hour left to submit your move",
                                body: `${game.name || `Game #${game.gameId}`}, Turn ${game.currentTurn}: about 1 hour until the deadline.`,
                                url: `/game/${game.publicId || game.gameId}`,
                                tag: `deadline-${game.gameId}-${game.currentTurn}`,
                            });
                        }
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
