import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js"; // Adjust import path if schema.js is elsewhere
import { eq, and } from "drizzle-orm";
import bcrypt from "bcrypt";
import crypto from "crypto"; // For generating tokens
import { sendVerificationEmail } from "./emailService.js"; // Import the email service
// --- Database Connection ---
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql);
// --- Configuration ---
const PASSWORD_HASH_ROUNDS = 10; // Number of bcrypt rounds
const VERIFICATION_TOKEN_EXPIRY_HOURS = 24; // Token validity period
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
        // Validate password complexity (best practices as discussed)
        const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
        if (!passwordRegex.test(password)) {
            return {
                statusCode: 400,
                body: JSON.stringify({
                    message: "Password must be at least 8 characters long and contain an uppercase letter, a lowercase letter, a number, and a special character.",
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Check if user already exists (by email or username)
        const existingUsers = await db
            .select()
            .from(schema.users)
            .where(and(eq(schema.users.email, email), eq(schema.users.username, username)))
            .limit(1);
        if (existingUsers.length > 0) {
            // Check which one exists to provide a more specific error
            if (existingUsers[0].email === email) {
                return {
                    statusCode: 409, // Conflict
                    body: JSON.stringify({
                        message: "An account with this email already exists.",
                    }),
                    headers: { "Content-Type": "application/json" },
                };
            }
            if (existingUsers[0].username === username) {
                return {
                    statusCode: 409, // Conflict
                    body: JSON.stringify({
                        message: "A user with this username already exists.",
                    }),
                    headers: { "Content-Type": "application/json" },
                };
            }
        }
        // Hash the password
        const saltRounds = PASSWORD_HASH_ROUNDS; // Configurable rounds
        const passwordHash = await bcrypt.hash(password, saltRounds);
        // Generate verification token
        const verificationToken = generateToken();
        const verificationTokenExpiresAt = new Date();
        verificationTokenExpiresAt.setHours(verificationTokenExpiresAt.getHours() + VERIFICATION_TOKEN_EXPIRY_HOURS);
        // Insert new user into the database
        await db.insert(schema.users).values({
            username,
            email,
            passwordHash,
            verificationToken,
            verificationTokenExpiresAt,
            emailVerified: false, // User needs to verify
            isPremiumUser: false, // Default to not premium
            // Other fields like resetToken, premiumExpiresAt will be null initially
        });
        // Send verification email
        const emailSent = await sendVerificationEmail(email, verificationToken);
        if (!emailSent) {
            // Log this, but still proceed with success response, as user is created
            console.warn(`[Register] User ${username} registered, but verification email failed to send.`);
            // Optionally, you could return a partial success or prompt user to resend
        }
        return {
            statusCode: 201, // Created
            body: JSON.stringify({
                message: "User registered successfully. Please check your email to verify your account.",
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Registration error:", error);
        // Check for specific Drizzle errors or general errors
        if (error.message.includes("duplicate key value violates unique constraint")) {
            // This catch might be redundant if the check above is thorough, but good as a fallback.
            return {
                statusCode: 409, // Conflict
                body: JSON.stringify({
                    message: "An account with this email or username already exists.",
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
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
