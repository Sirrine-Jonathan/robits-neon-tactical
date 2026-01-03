import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import { users } from "../../db/schema.js";
import { eq } from "drizzle-orm";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken"; // Assuming jsonwebtoken is installed
// --- Database Connection ---
// Ensure NETLIFY_DATABASE_URL is set in your Netlify environment variables
if (!process.env.NETLIFY_DATABASE_URL) {
    // This will cause the function to fail safely and log the error
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql);
// --- JWT Configuration ---
// Ensure JWT_SECRET is set in your Netlify environment variables for security
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = "1h"; // Token expiration time
export const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    if (!JWT_SECRET) {
        console.error("JWT_SECRET is not set. Please configure it in environment variables.");
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Server configuration error. JWT secret not found.",
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const { email, password } = JSON.parse(event.body || "{}");
        // Basic validation
        if (!email || !password) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Email and password are required." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Find user by email
        const userResult = await db
            .select()
            .from(users)
            .where(eq(users.email, email))
            .limit(1);
        const user = userResult[0];
        if (!user) {
            return {
                statusCode: 401,
                body: JSON.stringify({ message: "Invalid credentials." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Check if email is verified
        if (!user.emailVerified) {
            return {
                statusCode: 403, // Forbidden
                body: JSON.stringify({
                    message: "Email not verified. Please verify your email first.",
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Compare passwords
        const passwordMatch = await bcrypt.compare(password, user.passwordHash);
        if (!passwordMatch) {
            return {
                statusCode: 401,
                body: JSON.stringify({ message: "Invalid credentials." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Generate JWT
        const token = jwt.sign({
            userId: user.userId,
            email: user.email,
            username: user.username,
            isPremium: user.isPremiumUser,
        }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
        // Return token and basic user info
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "Login successful.",
                token,
                user: {
                    userId: user.userId,
                    username: user.username,
                    email: user.email,
                    isPremiumUser: user.isPremiumUser,
                    // Add other relevant user details here if needed
                },
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Login error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error during login.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
