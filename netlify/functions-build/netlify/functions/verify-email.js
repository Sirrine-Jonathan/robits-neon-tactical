import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js";
import { eq, and, sql as drizzleSql, gt } from "drizzle-orm";
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql);
// The base URL of your frontend application. Set this in your Netlify environment variables.
const APP_URL = process.env.APP_URL || "http://localhost:8888";
const jsonHeaders = {
    "Content-Type": "application/json",
};
export const handler = async (event) => {
    if (event.httpMethod !== "GET") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: jsonHeaders,
        };
    }
    try {
        const token = event.queryStringParameters?.token;
        if (!token) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Verification token is missing." }),
                headers: jsonHeaders,
            };
        }
        // Find user by verification token and check if token is still valid (not expired)
        const userResult = await db
            .select()
            .from(schema.users)
            .where(and(eq(schema.users.verificationToken, token), gt(schema.users.verificationTokenExpiresAt, drizzleSql `now()`) // Check if expiration is in the future
        ))
            .limit(1);
        const user = userResult[0];
        if (!user) {
            return {
                statusCode: 400, // Bad Request or Invalid Token
                body: JSON.stringify({
                    message: "Invalid or expired verification token.",
                }),
                headers: jsonHeaders,
            };
        }
        // Mark email as verified and clear the token
        await db
            .update(schema.users)
            .set({
            emailVerified: true,
            verificationToken: null,
            verificationTokenExpiresAt: null,
        })
            .where(eq(schema.users.userId, user.userId)); // Use userId for update, more robust than token
        // Redirect to the login page with a success message
        const successUrl = new URL("/login", APP_URL);
        successUrl.searchParams.set("verified", "true");
        // Explicitly type the headers for the redirect to satisfy the HandlerResponse type
        return {
            statusCode: 302, // Found (Redirect)
            headers: {
                Location: successUrl.toString(),
                "Cache-Control": "no-cache", // Ensure the browser doesn't cache the redirect
            },
            body: "", // Body is not needed for a 302 redirect
        };
    }
    catch (error) {
        console.error("Email verification error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error during email verification.",
                error: error.message,
            }),
            headers: jsonHeaders,
        };
    }
};
