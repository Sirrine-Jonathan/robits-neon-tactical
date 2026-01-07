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
        return { statusCode: 405, body: "Method Not Allowed" };
    }
    const authHeader = event.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return { statusCode: 401, body: "Unauthorized" };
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
        return { statusCode: 401, body: "Invalid token" };
    }
    try {
        const arcadeGameId = userId * -1;
        // 1. Wipe everything related to this specific arcade ID
        await db.delete(schema.turnResults).where(eq(schema.turnResults.gameId, arcadeGameId));
        await db.delete(schema.gameMoves).where(eq(schema.gameMoves.gameId, arcadeGameId));
        await db.delete(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, arcadeGameId));
        await db.delete(schema.games).where(eq(schema.games.gameId, arcadeGameId));
        return {
            statusCode: 200,
            body: JSON.stringify({ message: "Arcade session deleted successfully." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Delete arcade error:", error);
        return { statusCode: 500, body: error.message };
    }
};
