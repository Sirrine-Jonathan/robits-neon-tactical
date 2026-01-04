import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { executeMultiplayerTurn } from "./gameEngine";
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql, { schema });
const JWT_SECRET = process.env.JWT_SECRET;
const PLAYER_MAX_COMMANDS = 7;
export const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    // 1. Authentication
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
        const decoded = jwt.verify(token, JWT_SECRET);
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
        // 2. Validate input
        if (!gameId || turnNumber === undefined || !Array.isArray(moves)) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Game ID, turn number, and moves array are required." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 3. Verify user is a player in the game and get their gamePlayerId
        const gamePlayer = (await db.select().from(schema.gamePlayers).where(and(eq(schema.gamePlayers.gameId, gameId), eq(schema.gamePlayers.userId, userId))).limit(1))[0];
        if (!gamePlayer) {
            return {
                statusCode: 403,
                body: JSON.stringify({ message: "Forbidden. You are not a player in this game." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 4. Verify game state and turn
        const game = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];
        if (!game) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Game does not exist." }),
            };
        }
        // Allow moves for turn 1 while waiting, otherwise must be active
        if (game.status !== 'active' && !(game.status === 'waiting' && turnNumber === 1)) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: `Game is not active (Status: ${game.status}).` }),
            };
        }
        if (game.currentTurn !== turnNumber) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: `Moves can only be submitted for current turn (${game.currentTurn}).` }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 5. Check 24-hour timeout for skip logic
        const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
        const now = new Date();
        const isTimeout = (now.getTime() - new Date(game.lastTurnAt).getTime()) > TWENTY_FOUR_HOURS;
        // 6. Check if moves already submitted
        const existingMoves = await db.select().from(schema.gameMoves).where(and(eq(schema.gameMoves.gameId, gameId), eq(schema.gameMoves.playerId, gamePlayer.id), eq(schema.gameMoves.turnNumber, turnNumber)));
        if (existingMoves.length > 0 && !isTimeout) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Moves already submitted for this turn." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 7. Insert moves if not timeout
        if (!isTimeout) {
            if (moves.length > PLAYER_MAX_COMMANDS) {
                return {
                    statusCode: 400,
                    body: JSON.stringify({ message: `Max ${PLAYER_MAX_COMMANDS} commands allowed.` }),
                    headers: { "Content-Type": "application/json" },
                };
            }
            await db.insert(schema.gameMoves).values({
                gameId,
                playerId: gamePlayer.id,
                turnNumber,
                moves: JSON.stringify(moves),
                lockedAt: new Date(),
            });
        }
        // 8. Check if all players have submitted OR timeout reached
        const allPlayers = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
        const submittedMoves = await db.select().from(schema.gameMoves).where(and(eq(schema.gameMoves.gameId, gameId), eq(schema.gameMoves.turnNumber, turnNumber)));
        let turnExecuted = false;
        if (submittedMoves.length === allPlayers.length || isTimeout) {
            // EXECUTE TURN
            const { updatedRobots, updatedCoins, executionLog } = await executeMultiplayerTurn(game, allPlayers, submittedMoves);
            // Update database in a "pseudo-transaction"
            for (const update of updatedRobots) {
                await db.update(schema.gamePlayers)
                    .set({ robotState: JSON.stringify(update.robotState) })
                    .where(eq(schema.gamePlayers.id, update.dbId));
            }
            const settings = JSON.parse(game.settings);
            settings.coins = updatedCoins;
            await db.update(schema.games)
                .set({
                currentTurn: game.currentTurn + 1,
                lastTurnAt: new Date(),
                settings: JSON.stringify(settings),
                executionLog: JSON.stringify(executionLog)
            })
                .where(eq(schema.games.gameId, gameId));
            turnExecuted = true;
        }
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: isTimeout ? "Turn executed due to timeout." : "Moves submitted successfully.",
                gameId,
                turnNumber,
                turnExecuted: turnExecuted,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Submit moves error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error submitting moves.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
