import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js";
import { eq, and } from "drizzle-orm";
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
    let requesterId;
    try {
        if (!JWT_SECRET)
            throw new Error("JWT Secret missing");
        const decoded = jwt.verify(token, JWT_SECRET);
        requesterId = decoded.userId;
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const { gameId, targetUserId } = JSON.parse(event.body || "{}");
        if (!gameId || !targetUserId) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "gameId and targetUserId are required." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 2. Verify Requester is in the game (and game exists)
        // We check if the user is a player in the game.
        // Also optional: Check if game is in 'waiting' state? Usually you only invite when waiting.
        const requesterParticipation = await db.query.gamePlayers.findFirst({
            where: and(eq(schema.gamePlayers.gameId, gameId), eq(schema.gamePlayers.userId, requesterId))
        });
        if (!requesterParticipation) {
            return {
                statusCode: 403,
                body: JSON.stringify({ message: "You must be in the game to invite others." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const game = await db.query.games.findFirst({
            where: eq(schema.games.gameId, gameId),
        });
        if (!game || game.status !== 'waiting') {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Game not found or not in waiting state." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 3. Verify Target User exists
        const targetUser = await db.query.users.findFirst({
            where: eq(schema.users.userId, targetUserId),
        });
        if (!targetUser) {
            return {
                statusCode: 404,
                body: JSON.stringify({ message: "Target user not found." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 4. Check if target is ALREADY in the game
        const targetParticipation = await db.query.gamePlayers.findFirst({
            where: and(eq(schema.gamePlayers.gameId, gameId), eq(schema.gamePlayers.userId, targetUserId))
        });
        if (targetParticipation) {
            return {
                statusCode: 409,
                body: JSON.stringify({ message: "User is already in the game." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 5. Create Notification
        const requesterName = (await db.query.users.findFirst({
            where: eq(schema.users.userId, requesterId),
            columns: { username: true }
        }))?.username || "Unknown Operator";
        await db.insert(schema.notifications).values({
            userId: targetUserId,
            type: "invite",
            title: "Mission Invite",
            message: `Operator ${requesterName} has invited you to join ${game.name || `Game #${gameId}`}.`,
            payload: JSON.stringify({ gameId, inviterId: requesterId }),
        });
        return {
            statusCode: 200,
            body: JSON.stringify({ message: "Invite sent successfully." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Invite player error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error inviting player.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
