import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js";
import { eq, count, or, and, lt, inArray } from "drizzle-orm";
import jwt from "jsonwebtoken";
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql, { schema }); // Pass schema to drizzle
const JWT_SECRET = process.env.JWT_SECRET;
export const handler = async (event) => {
    if (event.httpMethod !== "GET") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    // 1. Authentication
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        console.warn("Authentication failed: Missing or malformed Authorization header.", {
            hasHeader: !!authHeader,
            headerValue: authHeader ? "present" : "missing"
        });
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Missing token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const token = authHeader.split(" ")[1];
    let userId;
    try {
        if (!JWT_SECRET) {
            console.error("JWT_SECRET is not defined in the environment.");
            throw new Error("JWT Secret missing");
        }
        const decoded = jwt.verify(token, JWT_SECRET);
        userId = decoded.userId;
    }
    catch (error) {
        console.warn("Authentication failed: Invalid token.", {
            error: error.message,
            tokenPreview: token ? `${token.substring(0, 10)}...` : "none"
        });
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        // 1.5 Auto-terminate games older than 3 days
        const threeDaysAgo = new Date();
        threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
        await db.update(schema.games)
            .set({ status: 'cancelled' })
            .where(and(eq(schema.games.status, 'waiting'), lt(schema.games.createdAt, threeDaysAgo)));
        // 1.5.5 Mark active games as abandoned if lastTurnAt > 3 days
        await db.update(schema.games)
            .set({ status: 'abandoned', updatedAt: new Date() })
            .where(and(eq(schema.games.status, 'active'), lt(schema.games.lastTurnAt, threeDaysAgo)));
        // 1.6 Delete cancelled or abandoned games older than 1 day
        const oneDayAgo = new Date();
        oneDayAgo.setDate(oneDayAgo.getDate() - 1);
        const staleGames = await db.select({ gameId: schema.games.gameId })
            .from(schema.games)
            .where(and(or(eq(schema.games.status, 'cancelled'), eq(schema.games.status, 'abandoned')), lt(schema.games.updatedAt, oneDayAgo)));
        if (staleGames.length > 0) {
            const staleGameIds = staleGames.map(g => g.gameId);
            // Delete dependent records first
            await db.delete(schema.gameMoves).where(inArray(schema.gameMoves.gameId, staleGameIds));
            await db.delete(schema.gamePlayers).where(inArray(schema.gamePlayers.gameId, staleGameIds));
            await db.delete(schema.games).where(inArray(schema.games.gameId, staleGameIds));
        }
        // 2. Query for waiting games and player counts
        const gamesWithPlayers = await db
            .select({
            gameId: schema.games.gameId,
            name: schema.games.name,
            status: schema.games.status,
            currentTurn: schema.games.currentTurn,
            createdAt: schema.games.createdAt,
            playersCount: count(schema.gamePlayers.id),
        })
            .from(schema.games)
            .leftJoin(schema.gamePlayers, eq(schema.games.gameId, schema.gamePlayers.gameId))
            .where(and(or(eq(schema.games.status, 'waiting'), eq(schema.games.status, 'active')), eq(schema.games.isSingleplayer, false)))
            .groupBy(schema.games.gameId, schema.games.name, schema.games.status, schema.games.currentTurn, schema.games.createdAt);
        // 3. Get games where current user is a participant
        const userGames = await db
            .select({ gameId: schema.gamePlayers.gameId })
            .from(schema.gamePlayers)
            .where(eq(schema.gamePlayers.userId, userId));
        const userGameIds = new Set(userGames.map(g => g.gameId));
        const availableGames = gamesWithPlayers.filter(game => game.status === 'waiting' &&
            game.playersCount < 4 &&
            !userGameIds.has(game.gameId));
        const myGames = gamesWithPlayers.filter(game => userGameIds.has(game.gameId));
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "Games fetched successfully.",
                availableGames,
                myGames
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("List games error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error listing games.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
