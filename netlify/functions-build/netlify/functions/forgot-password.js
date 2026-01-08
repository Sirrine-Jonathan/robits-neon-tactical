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
const crypto_1 = __importDefault(require("crypto")); // For generating tokens
const emailService_1 = require("./emailService"); // Import the email service
// --- Database Connection ---
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = (0, serverless_1.neon)(process.env.NETLIFY_DATABASE_URL);
const db = (0, neon_http_1.drizzle)(sql);
// --- Configuration ---
const PASSWORD_RESET_TOKEN_EXPIRY_HOURS = 1; // Token validity period for password reset
// --- Helper to generate a secure random token ---
const generateToken = (length = 32) => {
    return crypto_1.default.randomBytes(length).toString("hex");
};
const handler = async (event) => {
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
            .where((0, drizzle_orm_1.eq)(schema.users.email, email))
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
            .where((0, drizzle_orm_1.eq)(schema.users.userId, user.userId)); // Use userId for safety
        // Send password reset email
        const emailSent = await (0, emailService_1.sendPasswordResetEmail)(email, resetToken);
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
exports.handler = handler;
