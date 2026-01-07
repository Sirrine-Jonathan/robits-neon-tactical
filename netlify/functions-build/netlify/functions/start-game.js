import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js";
import { eq } from "drizzle-orm";
import jwt from "jsonwebtoken";
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql, { schema });
const JWT_SECRET = process.env.JWT_SECRET;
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
        const { gameId } = JSON.parse(event.body || "{}");
        if (!gameId) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Game ID is required." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 2. Fetch game and check if user is host (PLAYER_1)
        const game = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];
        if (!game) {
            return { statusCode: 404, body: JSON.stringify({ message: "Game not found." }) };
        }
        if (game.status !== "waiting") {
            return { statusCode: 400, body: JSON.stringify({ message: "Game is already started or finished." }) };
        }
        const players = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
        const host = players.find(p => p.team === "PLAYER_1" && p.userId === userId);
        if (!host) {
            return { statusCode: 403, body: JSON.stringify({ message: "Forbidden. Only the host can start the game." }) };
        }
        if (players.length < 2) {
            return { statusCode: 400, body: JSON.stringify({ message: "At least 2 players are required to start." }) };
        }
        // 3. Update game status to active and set lastTurnAt
        await db.update(schema.games).set({
            status: "active",
            lastTurnAt: new Date()
        }).where(eq(schema.games.gameId, gameId));
        // 4. Notify all players
        const notificationValues = players
            .filter(p => p.userId !== null)
            .map(p => ({
            userId: p.userId,
            type: "game_start",
            title: "Mission Initialized",
            message: `Game #${gameId} has started! Deploy your logic.`,
            payload: JSON.stringify({ gameId }),
        }));
        if (notificationValues.length > 0) {
            await db.insert(schema.notifications).values(notificationValues);
        }
        return {
            statusCode: 200,
            body: JSON.stringify({ message: "Game started successfully.", gameId }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Start game error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({ message: "Internal Server Error starting game.", error: error.message }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
