import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema";
import { eq, count } from "drizzle-orm";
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
    try {
        if (!JWT_SECRET) {
            console.error("JWT_SECRET is not defined in the environment.");
            throw new Error("JWT Secret missing");
        }
        jwt.verify(token, JWT_SECRET); // Just verify token validity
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
        // 2. Query for waiting games and player counts
        const gamesWithPlayers = await db
            .select({
            gameId: schema.games.gameId,
            status: schema.games.status,
            currentTurn: schema.games.currentTurn,
            createdAt: schema.games.createdAt,
            playersCount: count(schema.gamePlayers.id), // Count players per game
        })
            .from(schema.games)
            .leftJoin(schema.gamePlayers, eq(schema.games.gameId, schema.gamePlayers.gameId))
            .where(eq(schema.games.status, 'waiting')) // Only list games waiting for players
            .groupBy(schema.games.gameId, schema.games.status, schema.games.currentTurn, schema.games.createdAt);
        // Filter out games that are full (e.g., max 2 players for now)
        const availableGames = gamesWithPlayers.filter(game => game.playersCount < 2); // Assuming 2 players max
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "Available games fetched successfully.",
                games: availableGames,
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
