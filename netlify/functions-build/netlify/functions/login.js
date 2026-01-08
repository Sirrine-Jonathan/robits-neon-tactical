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
const schema = __importStar(require("../../db/schema"));
const drizzle_orm_1 = require("drizzle-orm");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken")); // Assuming jsonwebtoken is installed
const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const dbUrl = process.env.NETLIFY_DATABASE_URL;
    const JWT_SECRET = process.env.JWT_SECRET;
    const JWT_EXPIRES_IN = "1h"; // Token expiration time
    if (!dbUrl) {
        console.error("NETLIFY_DATABASE_URL is not set.");
        return {
            statusCode: 500,
            body: JSON.stringify({ message: "Server configuration error: Database URL missing." }),
        };
    }
    if (!JWT_SECRET) {
        console.error("JWT_SECRET is not set.");
        return {
            statusCode: 500,
            body: JSON.stringify({ message: "Server configuration error: JWT secret missing." }),
        };
    }
    try {
        const sql = (0, serverless_1.neon)(dbUrl);
        const db = (0, neon_http_1.drizzle)(sql);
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
            .from(schema.users)
            .where((0, drizzle_orm_1.eq)(schema.users.email, email))
            .limit(1);
        const user = userResult[0];
        if (!user) {
            return {
                statusCode: 401,
                body: JSON.stringify({ message: "Invalid credentials." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Compare passwords
        const passwordMatch = await bcryptjs_1.default.compare(password, user.passwordHash);
        if (!passwordMatch) {
            return {
                statusCode: 401,
                body: JSON.stringify({ message: "Invalid credentials." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Generate JWT
        const token = jsonwebtoken_1.default.sign({
            userId: user.userId,
            email: user.email,
            username: user.username,
            isPremium: user.isPremiumUser,
            emailVerified: user.emailVerified,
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
                    emailVerified: user.emailVerified,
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
exports.handler = handler;
