import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js";
import { or, eq } from "drizzle-orm";
import bcrypt from "bcrypt";
import crypto from "crypto";
import { sendVerificationEmail } from "./emailService.js";
// --- Environment Variable Checks ---
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
if (!process.env.JWT_SECRET) {
    // JWT_SECRET is still needed for login, so we keep the check.
    throw new Error("JWT_SECRET environment variable is not set.");
}
// --- Database Connection ---
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql);
// --- Constants ---
const SALT_ROUNDS = 10; // For password hashing
const VERIFICATION_TOKEN_LENGTH = 32;
const VERIFICATION_TOKEN_EXPIRY_HOURS = 24;
export const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const { username, email, password } = JSON.parse(event.body || "{}");
        // Basic validation
        if (!username || !email || !password) {
            return {
                statusCode: 400,
                body: JSON.stringify({
                    message: "Username, email, and password are required.",
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Check if user already exists
        const existingUser = await db
            .select()
            .from(schema.users)
            .where(or(eq(schema.users.email, email), eq(schema.users.username, username)))
            .limit(1);
        if (existingUser.length > 0) {
            return {
                statusCode: 409, // Conflict
                body: JSON.stringify({
                    message: "User with this email or username already exists.",
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Hash the password
        const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
        // Generate a verification token
        const verificationToken = crypto
            .randomBytes(VERIFICATION_TOKEN_LENGTH)
            .toString("hex");
        const expiresAt = new Date(Date.now() + VERIFICATION_TOKEN_EXPIRY_HOURS * 60 * 60 * 1000);
        // Create the new user
        await db.insert(schema.users).values({
            username,
            email,
            passwordHash,
            emailVerified: false, // Explicitly set to false
            verificationToken,
            verificationTokenExpiresAt: expiresAt,
        });
        // Send the verification email
        const emailSent = await sendVerificationEmail(email, verificationToken);
        if (!emailSent) {
            // Log the error but don't fail the registration. The user can request another verification email.
            console.error(`Failed to send verification email to ${email}.`);
        }
        return {
            statusCode: 201,
            body: JSON.stringify({
                message: "User registered successfully. Please check your email for verification.",
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Registration error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error during registration.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
