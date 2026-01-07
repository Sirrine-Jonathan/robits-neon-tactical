import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js";
import { ilike } from "drizzle-orm";
import jwt from "jsonwebtoken";
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql, { schema });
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
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Missing token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const token = authHeader.split(" ")[1];
    try {
        if (!JWT_SECRET)
            throw new Error("JWT Secret missing");
        jwt.verify(token, JWT_SECRET);
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const query = event.queryStringParameters?.q;
        if (!query || query.length < 2) {
            return {
                statusCode: 200,
                body: JSON.stringify({ users: [] }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Search for users with username matching the query
        // distinct limit to avoid leaking too much info or performance hits
        const foundUsers = await db.query.users.findMany({
            where: ilike(schema.users.username, `%${query}%`),
            columns: {
                userId: true,
                username: true,
            },
            limit: 10,
        });
        return {
            statusCode: 200,
            body: JSON.stringify({ users: foundUsers }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Search users error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error searching users.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
