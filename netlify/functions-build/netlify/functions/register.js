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
const crypto_1 = __importDefault(require("crypto")); // For generating tokens
const emailService_1 = require("./emailService"); // Import the email service
// --- Database Connection ---
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = (0, serverless_1.neon)(process.env.NETLIFY_DATABASE_URL);
const db = (0, neon_http_1.drizzle)(sql);
// --- Configuration ---
const PASSWORD_HASH_ROUNDS = 10; // Number of bcrypt rounds
const VERIFICATION_TOKEN_EXPIRY_HOURS = 24; // Token validity period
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
            .where((0, drizzle_orm_1.or)((0, drizzle_orm_1.eq)(schema.users.email, email), (0, drizzle_orm_1.eq)(schema.users.username, username)))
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
        const passwordHash = await bcryptjs_1.default.hash(password, saltRounds);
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
        const emailSent = await (0, emailService_1.sendVerificationEmail)(email, verificationToken);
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
exports.handler = handler;
