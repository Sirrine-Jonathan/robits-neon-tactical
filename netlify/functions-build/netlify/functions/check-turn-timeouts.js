import { schedule } from "@netlify/functions";
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js";
import { eq, and, like } from "drizzle-orm";
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql, { schema });
// Run every hour
export const handler = schedule("@hourly", async (event) => {
    console.log("Running turn timeout check...");
    try {
        const now = new Date();
        const activeGames = await db.query.games.findMany({
            where: eq(schema.games.status, "active"),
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
                    where: and(eq(schema.gamePlayers.gameId, game.gameId))
                });
                const humanPlayers = gamePlayers.filter(p => p.userId !== null);
                if (humanPlayers.length === 0)
                    continue;
                const submittedMoves = await db.query.gameMoves.findMany({
                    where: and(eq(schema.gameMoves.gameId, game.gameId), eq(schema.gameMoves.turnNumber, game.currentTurn))
                });
                const submittedPlayerIds = submittedMoves.map(m => m.playerId);
                const pendingPlayers = humanPlayers.filter(p => !submittedPlayerIds.includes(p.id));
                for (const player of pendingPlayers) {
                    // Check if reminder already sent for this turn
                    // We use a LIKE query on payload for simplicity, assuming standard formatting
                    // Payload: {"gameId":123,"turnNumber":5}
                    const existingNotification = await db.query.notifications.findFirst({
                        where: and(eq(schema.notifications.userId, player.userId), eq(schema.notifications.type, "move_reminder"), like(schema.notifications.payload, `%"gameId":${game.gameId}%"turnNumber":${game.currentTurn}%`))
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
