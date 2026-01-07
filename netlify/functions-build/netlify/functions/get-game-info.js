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
    if (event.httpMethod !== "GET") {
        return { statusCode: 405, body: "Method Not Allowed" };
    }
    // Auth optional? No, typically authenticated users view it.
    const authHeader = event.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return { statusCode: 401, body: "Unauthorized" };
    }
    const token = authHeader.split(" ")[1];
    try {
        if (!JWT_SECRET)
            throw new Error("JWT Secret missing");
        jwt.verify(token, JWT_SECRET);
    }
    catch (error) {
        return { statusCode: 401, body: "Invalid token" };
    }
    const pathParts = event.path.split('/');
    const gameIdParam = pathParts[pathParts.length - 1];
    const gameId = parseInt(gameIdParam);
    if (isNaN(gameId)) {
        return { statusCode: 400, body: "Invalid Game ID" };
    }
    try {
        const game = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];
        if (!game) {
            return { statusCode: 404, body: JSON.stringify({ message: "Game not found" }) };
        }
        const players = await db.select({
            username: schema.users.username,
            team: schema.gamePlayers.team,
            color: schema.gamePlayers.robotState
        })
            .from(schema.gamePlayers)
            .leftJoin(schema.users, eq(schema.gamePlayers.userId, schema.users.userId))
            .where(eq(schema.gamePlayers.gameId, gameId));
        const playerList = players.map(p => {
            const state = JSON.parse(p.color || "{}"); // robotState is a string
            return {
                username: p.username || (p.team.startsWith("BOT") ? p.team : "Unknown"),
                color: state.color || "gray"
            };
        });
        return {
            statusCode: 200,
            body: JSON.stringify({
                gameId: game.gameId,
                name: game.name,
                status: game.status,
                players: playerList,
                isSingleplayer: game.isSingleplayer
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        return { statusCode: 500, body: error.message };
    }
};
