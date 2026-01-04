import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import jwt from "jsonwebtoken";
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql, { schema });
const JWT_SECRET = process.env.JWT_SECRET;
const PLAYER_MAX_COMMANDS = 7; // This should ideally come from constants.ts or game settings
export const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    // 1. Authentication
    const authHeader = event.headers.authorization;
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
        if (moves.length > PLAYER_MAX_COMMANDS) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: `Max ${PLAYER_MAX_COMMANDS} commands allowed.` }),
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
        if (!game || game.status !== 'active') {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Game is not active or does not exist." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        if (game.currentTurn !== turnNumber) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: `Moves can only be submitted for current turn (${game.currentTurn}).` }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 5. Check if moves already submitted for this player and turn
        const existingMoves = await db.select().from(schema.gameMoves).where(and(eq(schema.gameMoves.gameId, gameId), eq(schema.gameMoves.playerId, gamePlayer.id), eq(schema.gameMoves.turnNumber, turnNumber)));
        if (existingMoves.length > 0) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Moves already submitted for this turn." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 6. Insert moves
        await db.insert(schema.gameMoves).values({
            gameId,
            playerId: gamePlayer.id,
            turnNumber,
            moves: JSON.stringify(moves),
            lockedAt: new Date(),
        });
        // 7. Check if all players have submitted moves and trigger turn execution
        const allPlayers = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
        const submittedMovesCount = (await db.select().from(schema.gameMoves).where(and(eq(schema.gameMoves.gameId, gameId), eq(schema.gameMoves.turnNumber, turnNumber)))).length;
        let turnExecuted = false;
        if (submittedMovesCount === allPlayers.length) {
            // All players submitted, trigger turn execution
            // This could be a separate Netlify Function call (async) or inline.
            // For simplicity, we'll indicate it in the response for now.
            // The actual complex turn execution logic will be implemented as a separate step.
            console.log(`Game ${gameId}, Turn ${turnNumber}: All players submitted. Triggering execution.`);
            turnExecuted = true;
            // The next step in development would be to call a function here
            // like executeGameTurn(gameId, turnNumber);
        }
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "Moves submitted successfully.",
                gameId,
                turnNumber,
                turnExecuted: turnExecuted, // Indicate if turn was executed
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
