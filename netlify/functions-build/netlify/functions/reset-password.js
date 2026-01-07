import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js"; // Adjust import path if schema.js is elsewhere
import { eq, and, sql as sqlDrizzle } from "drizzle-orm";
import bcrypt from "bcryptjs";
// --- Database Connection ---
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql);
// --- Configuration ---
const PASSWORD_HASH_ROUNDS = 10; // Number of bcrypt rounds
const PASSWORD_RESET_TOKEN_EXPIRY_HOURS = 1; // Should match expiry set in forgot-password.ts
// --- Redirect URLs ---
const SUCCESS_REDIRECT_URL = process.env.NEXT_PUBLIC_APP_URL
    ? `${process.env.NEXT_PUBLIC_APP_URL}/login?reset=true`
    : "/login?reset=true"; // Fallback for local development
const FAILURE_REDIRECT_URL = process.env.NEXT_PUBLIC_APP_URL
    ? `${process.env.NEXT_PUBLIC_APP_URL}/login?reset_failed=true`
    : "/login?reset_failed=true"; // Fallback for local development
export const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const { token, newPassword } = JSON.parse(event.body || "{}");
        // Basic validation
        if (!token || !newPassword) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Token and new password are required." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Validate password complexity (best practices as discussed)
        const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
        if (!passwordRegex.test(newPassword)) {
            return {
                statusCode: 400,
                body: JSON.stringify({
                    message: "Password must be at least 8 characters long and contain an uppercase letter, a lowercase letter, a number, and a special character.",
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const now = new Date();
        // Find user by reset token and ensure it's not expired
        const userResult = await db
            .select()
            .from(schema.users)
            .where(and(eq(schema.users.resetToken, token), sqlDrizzle `reset_token_expires_at > ${now}` // Ensure token is not expired
        ))
            .limit(1);
        const user = userResult[0];
        if (!user) {
            // Token not found or expired
            return {
                statusCode: 400, // Bad Request, token is invalid or expired
                body: JSON.stringify({ message: "Invalid or expired password reset token." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Hash the new password
        const saltRounds = PASSWORD_HASH_ROUNDS;
        const newPasswordHash = await bcrypt.hash(newPassword, saltRounds);
        // Update user's password and clear reset token fields
        await db
            .update(schema.users)
            .set({
            passwordHash: newPasswordHash,
            resetToken: null,
            resetTokenExpiresAt: null,
        })
            .where(eq(schema.users.userId, user.userId)); // Use userId for safety
        // Redirect to a success page (e.g., login with a success message)
        return {
            statusCode: 302, // Found (Redirect)
            headers: {
                Location: SUCCESS_REDIRECT_URL,
                "Content-Type": "application/json",
            },
        };
    }
    catch (error) {
        console.error("Password reset error:", error);
        // Redirect to failure page on any error
        return {
            statusCode: 302,
            headers: {
                Location: FAILURE_REDIRECT_URL,
                "Content-Type": "application/json",
            },
        };
    }
};
