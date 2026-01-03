import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js"; // Adjust import path if schema.js is elsewhere
import { eq } from "drizzle-orm";
import crypto from "crypto"; // For generating tokens
import { sendPasswordResetEmail } from "./emailService.js"; // Import the email service
// --- Database Connection ---
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql);
// --- Configuration ---
const PASSWORD_RESET_TOKEN_EXPIRY_HOURS = 1; // Token validity period for password reset
// --- Helper to generate a secure random token ---
const generateToken = (length = 32) => {
    return crypto.randomBytes(length).toString("hex");
};
export const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const { email } = JSON.parse(event.body || "{}");
        // Basic validation
        if (!email) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Email is required." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Find user by email
        const userResult = await db
            .select()
            .from(schema.users)
            .where(eq(schema.users.email, email))
            .limit(1);
        const user = userResult[0];
        if (!user) {
            // If user doesn't exist, still return success to avoid leaking information
            // but don't send an email. Or return a "not found" message if preferred.
            // For security, we often return a generic success message.
            console.warn(`Password reset requested for non-existent email: ${email}`);
            return {
                statusCode: 200, // Still a success to avoid information leakage
                body: JSON.stringify({ message: "If an account with that email exists, a password reset link has been sent." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Generate reset token and expiry
        const resetToken = generateToken();
        const resetTokenExpiresAt = new Date();
        resetTokenExpiresAt.setHours(resetTokenExpiresAt.getHours() + PASSWORD_RESET_TOKEN_EXPIRY_HOURS);
        // Update user with reset token and expiry
        await db
            .update(schema.users)
            .set({
            resetToken,
            resetTokenExpiresAt,
        })
            .where(eq(schema.users.userId, user.userId)); // Use userId for safety
        // Send password reset email
        const emailSent = await sendPasswordResetEmail(email, resetToken);
        if (!emailSent) {
            console.warn(`Password reset email failed to send for user ${user.username} (${email}).`);
            // User is still technically processed, but email sending failed.
            // We can return a success message here.
        }
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "If an account with that email exists, a password reset link has been sent.",
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Forgot password error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error during password reset request.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
