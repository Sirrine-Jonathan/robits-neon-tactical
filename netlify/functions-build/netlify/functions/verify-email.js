"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.handler = void 0;
const neon_http_1 = require("drizzle-orm/neon-http");
const serverless_1 = require("@neondatabase/serverless");
const schema = __importStar(require("../../db/schema")); // Adjust import path if schema.js is elsewhere
const drizzle_orm_1 = require("drizzle-orm"); // Import sql for timestamp comparison
// --- Database Connection ---
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = (0, serverless_1.neon)(process.env.NETLIFY_DATABASE_URL);
const db = (0, neon_http_1.drizzle)(sql);
// --- Configuration ---
const VERIFICATION_TOKEN_EXPIRY_HOURS = 24; // Should match the expiry set during registration
// --- Redirect URLs ---
const SUCCESS_REDIRECT_URL = process.env.NEXT_PUBLIC_APP_URL
    ? `${process.env.NEXT_PUBLIC_APP_URL}/login?verified=true`
    : "/login?verified=true"; // Fallback for local dev
const FAILURE_REDIRECT_URL = process.env.NEXT_PUBLIC_APP_URL
    ? `${process.env.NEXT_PUBLIC_APP_URL}/login?verification_failed=true`
    : "/login?verification_failed=true"; // Fallback for local dev
const handler = async (event) => {
    // Only allow GET requests for verification
    if (event.httpMethod !== "GET") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    // Extract token from query parameters
    const token = event.queryStringParameters?.token;
    if (!token) {
        // Redirect to failure page if no token is provided
        return {
            statusCode: 302, // Found (Redirect)
            headers: {
                Location: FAILURE_REDIRECT_URL,
                "Content-Type": "application/json", // Although redirecting, setting content type
            },
        };
    }
    try {
        // Find user by verification token and ensure it's not expired
        const now = new Date();
        const userResult = await db
            .select()
            .from(schema.users)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.users.verificationToken, token), (0, drizzle_orm_1.sql) `verification_token_expires_at > ${now}` // Ensure token is not expired
        ))
            .limit(1);
        const user = userResult[0];
        if (!user) {
            // Token not found or expired
            return {
                statusCode: 302,
                headers: {
                    Location: FAILURE_REDIRECT_URL,
                    "Content-Type": "application/json",
                },
            };
        }
        // Update user to mark email as verified and clear tokens
        await db
            .update(schema.users)
            .set({
            emailVerified: true,
            verificationToken: null,
            verificationTokenExpiresAt: null,
        })
            .where((0, drizzle_orm_1.eq)(schema.users.userId, user.userId)); // Use userId for safety
        // Redirect to a success page (e.g., login with a success message)
        return {
            statusCode: 302,
            headers: {
                Location: SUCCESS_REDIRECT_URL,
                "Content-Type": "application/json",
            },
        };
    }
    catch (error) {
        console.error("Email verification error:", error);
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
exports.handler = handler;
