import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js";
import { eq, and, sql as drizzleSql, gt } from "drizzle-orm";
import bcrypt from "bcrypt";
// --- Database Connection ---
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql);
// --- Constants ---
const SALT_ROUNDS = 10; // For password hashing
export const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const { token, newPassword, confirmPassword } = JSON.parse(event.body || "{}");
        // Basic validation
        if (!token || !newPassword || !confirmPassword) {
            return {
                statusCode: 400,
                body: JSON.stringify({
                    message: "Token, new password, and confirmation password are required.",
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        if (newPassword !== confirmPassword) {
            return {
                statusCode: 400,
                body: JSON.stringify({
                    message: "New password and confirmation password do not match.",
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Basic password strength check (can be expanded)
        if (newPassword.length < 8) {
            return {
                statusCode: 400,
                body: JSON.stringify({
                    message: "Password must be at least 8 characters long.",
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Find user by reset token and check if token is still valid (not expired)
        const userResult = await db
            .select()
            .from(schema.users)
            .where(and(eq(schema.users.resetToken, token), gt(schema.users.resetTokenExpiresAt, drizzleSql `now()`) // Check if expiration is in the future
        ))
            .limit(1);
        const user = userResult[0];
        if (!user) {
            return {
                statusCode: 400, // Bad Request or Invalid Token
                body: JSON.stringify({
                    message: "Invalid or expired password reset token.",
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Hash the new password
        const newPasswordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
        // Update the user's password and clear the reset token
        await db
            .update(schema.users)
            .set({
            passwordHash: newPasswordHash,
            resetToken: null,
            resetTokenExpiresAt: null,
        })
            .where(eq(schema.users.userId, user.userId)); // Use userId for update
        // Optional: Log out any active sessions for this user by invalidating JWTs or sessions.
        // This would require a mechanism to manage active sessions/tokens, which is beyond this function.
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "Password reset successfully. You can now log in with your new password.",
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Reset password error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error during password reset.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
