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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.handler = void 0;
const neon_http_1 = require("drizzle-orm/neon-http");
const serverless_1 = require("@neondatabase/serverless");
const schema = __importStar(require("../../db/schema")); // Adjust import path if schema.js is elsewhere
const drizzle_orm_1 = require("drizzle-orm");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
// --- Database Connection ---
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = (0, serverless_1.neon)(process.env.NETLIFY_DATABASE_URL);
const db = (0, neon_http_1.drizzle)(sql);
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
const handler = async (event) => {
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
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.users.resetToken, token), (0, drizzle_orm_1.sql) `reset_token_expires_at > ${now}` // Ensure token is not expired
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
        const newPasswordHash = await bcryptjs_1.default.hash(newPassword, saltRounds);
        // Update user's password and clear reset token fields
        await db
            .update(schema.users)
            .set({
            passwordHash: newPasswordHash,
            resetToken: null,
            resetTokenExpiresAt: null,
        })
            .where((0, drizzle_orm_1.eq)(schema.users.userId, user.userId)); // Use userId for safety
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
exports.handler = handler;
