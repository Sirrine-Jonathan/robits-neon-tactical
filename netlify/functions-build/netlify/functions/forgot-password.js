import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js";
import { eq } from "drizzle-orm";
import crypto from "crypto"; // For generating tokens
import { sendPasswordResetEmail } from "./emailService.js"; // Assuming email service is in a separate file
// --- Database Connection ---
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql);
// --- Constants ---
const RESET_TOKEN_LENGTH = 32; // Length of the reset token in bytes
const RESET_TOKEN_EXPIRY_HOURS = 1; // Token validity period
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
            // It's generally better to not reveal if an email exists or not for security.
            // Return a generic success message to avoid exposing user information.
            return {
                statusCode: 200,
                body: JSON.stringify({
                    message: "If an account with that email exists, a password reset email has been sent.",
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Generate a secure random token
        const resetToken = crypto.randomBytes(RESET_TOKEN_LENGTH).toString("hex");
        const expiresAt = new Date(Date.now() + RESET_TOKEN_EXPIRY_HOURS * 60 * 60 * 1000);
        // Update user with token and expiry
        await db
            .update(schema.users)
            .set({
            resetToken: resetToken,
            resetTokenExpiresAt: expiresAt,
        })
            .where(eq(schema.users.userId, user.userId));
        // Send the password reset email
        // TODO: Replace with actual email sending logic
        const emailSent = await sendPasswordResetEmail(email, resetToken);
        if (!emailSent) {
            console.error("Failed to send password reset email.");
            // Consider logging this failure more robustly
            return {
                statusCode: 503, // Service Unavailable (for email service)
                body: JSON.stringify({
                    message: "Failed to send password reset email. Please try again later.",
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "If an account with that email exists, a password reset email has been sent.",
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Forgot password error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error during password reset initiation.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
