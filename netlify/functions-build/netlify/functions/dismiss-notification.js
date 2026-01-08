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
        const { notificationId } = JSON.parse(event.body || "{}");
        if (!notificationId) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Notification ID is required." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        await db.delete(schema.notifications)
            .where(and(eq(schema.notifications.id, notificationId), eq(schema.notifications.userId, userId)));
        return {
            statusCode: 200,
            body: JSON.stringify({ message: "Notification dismissed." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Dismiss notification error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error dismissing notification.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
