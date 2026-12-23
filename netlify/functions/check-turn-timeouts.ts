import { schedule } from "@netlify/functions";
import { dispatchForNotifications } from "./utils/webhookDispatch";
import * as schema from "../../db/schema";
import { eq, and, like } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { inReminderWindow, turnDeadlineAt } from "./utils/turnDeadline";
import { sendPushToUsers } from "./utils/push";
import { withoutPresentViewers } from "./utils/presence";
import { rolloutResponseIfDisabled } from "./utils/rollout";
import {
  ensureGameEnvironmentColumn,
  gameEnvironmentOf,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";

// Run every hour
export const handler = schedule("@hourly", async (event) => {
  console.log("Running turn timeout check...");
  
  try {
    const db = getDbClient();
    await ensureGameEnvironmentColumn(db);
    // Scheduled functions run on the production deploy (no request
    // Host; APP_URL may name another environment). Reminders only
    // ever go out for this environment's matches: a production cron
    // must not nag dev/preview players into a deploy where their
    // game link would not resolve, and dev/preview matches get no
    // scheduled reminders at all.
    const environment = resolveGameEnvironment(event);
    const now = new Date();
    const activeGames = await db.query.games.findMany({
      where: and(
        eq(schema.games.status, "active"),
        eq(schema.games.environment, environment)
      ),
    });

    // Kill switch / stage drop pauses existing multiplayer matches
    // (submit-moves is gated), so do not nag players to lock moves
    // they cannot submit. Arcade singleplayer reminders continue.
    const multiplayerPaused = rolloutResponseIfDisabled("multiplayer") !== null;
    for (const game of activeGames) {
      if (multiplayerPaused && !game.isSingleplayer) continue;
      // Reminder window: last 3 hours before the per-game deadline
      // (last quarter for short deadlines). See utils/turnDeadline.
      if (inReminderWindow(game, now)) {
        const minutesLeft = Math.max(1, Math.round((turnDeadlineAt(game).getTime() - now.getTime()) / 60_000));
        const timeLeft = minutesLeft >= 90 ? `about ${Math.round(minutesLeft / 60)} hours` : `about ${minutesLeft} minutes`;
        
        // Find players who haven't moved
        const gamePlayers = await db.query.gamePlayers.findMany({
            where: and(
                eq(schema.gamePlayers.gameId, game.gameId),
                // Exclude bots (userId is null)
            )
        });
        
        const humanPlayers = gamePlayers.filter(p => p.userId !== null);
        if (humanPlayers.length === 0) continue;

        const submittedMoves = await db.query.gameMoves.findMany({
            where: and(
                eq(schema.gameMoves.gameId, game.gameId),
                eq(schema.gameMoves.turnNumber, game.currentTurn)
            )
        });

        const submittedPlayerIds = submittedMoves.map(m => m.playerId);
        
        const pendingPlayers = humanPlayers.filter(p => !submittedPlayerIds.includes(p.id));

        for (const player of pendingPlayers) {
            // Check if reminder already sent for this turn
            // We use a LIKE query on payload for simplicity, assuming standard formatting
            // Payload: {"gameId":123,"turnNumber":5}
            const priorReminders = await db.query.notifications.findMany({
                where: and(
                    eq(schema.notifications.userId, player.userId!),
                    eq(schema.notifications.type, "move_reminder")
                )
            });
            const existingNotification = priorReminders.find((n: any) => {
                try {
                    const payload = JSON.parse(n.payload || "{}");
                    return payload.gameId === game.gameId && payload.turnNumber === game.currentTurn;
                } catch { return false; }
            });

            if (!existingNotification) {
                const reminderNotification = {
                    userId: player.userId!,
                    type: "move_reminder",
                    title: "Action Required",
                    message: `Only ${timeLeft} remaining to lock in your program for ${game.name || `Game #${game.gameId}`}, Turn ${game.currentTurn}. After the deadline your robit auto-STAYs.`,
                    payload: JSON.stringify({ gameId: game.gameId, turnNumber: game.currentTurn, environment: gameEnvironmentOf(game) }),
                };
                await db.insert(schema.notifications).values(reminderNotification);
                await dispatchForNotifications(db, [reminderNotification]);
                console.log(`Sent reminder to User ${player.userId} for Game ${game.gameId}`);
            }

            // 1-hour deadline warning (push + in-app), once per turn.
            // The hourly cron plus a 65-minute window guarantees a
            // run lands inside the last hour without double-sending.
            if (minutesLeft <= 65) {
                const priorDeadline = await db.query.notifications.findMany({
                    where: and(
                        eq(schema.notifications.userId, player.userId!),
                        eq(schema.notifications.type, "deadline_1h")
                    )
                });
                const alreadyWarned = priorDeadline.some((n: any) => {
                    try {
                        const payload = JSON.parse(n.payload || "{}");
                        return payload.gameId === game.gameId && payload.turnNumber === game.currentTurn;
                    } catch { return false; }
                });
                if (!alreadyWarned) {
                    await db.insert(schema.notifications).values({
                        userId: player.userId!,
                        type: "deadline_1h",
                        title: "1 hour left",
                        message: `About 1 hour left to submit your move for ${game.name || `Game #${game.gameId}`}, Turn ${game.currentTurn}. After the deadline your robit auto-STAYs.`,
                        payload: JSON.stringify({ gameId: game.gameId, turnNumber: game.currentTurn, environment: gameEnvironmentOf(game) }),
                    });
                    await sendPushToUsers(db, await withoutPresentViewers(db, game.gameId, [player.userId!]), "deadline", {
                        title: "1 hour left to submit your move",
                        body: `${game.name || `Game #${game.gameId}`}, Turn ${game.currentTurn}: about 1 hour until the deadline.`,
                        url: `/game/${game.publicId || game.gameId}`,
                        tag: `deadline-${game.gameId}-${game.currentTurn}`,
                        environment: gameEnvironmentOf(game),
                    });
                }
            }
        }
      }
    }

    return {
      statusCode: 200,
    };
  } catch (error: any) {
    console.error("Check turn timeouts error:", error);
    return {
      statusCode: 500,
    };
  }
});
