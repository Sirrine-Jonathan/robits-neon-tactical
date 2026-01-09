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
const schema = __importStar(require("../../db/schema"));
const drizzle_orm_1 = require("drizzle-orm");
const auth_1 = require("./utils/auth");
const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const dbUrl = process.env.NETLIFY_DATABASE_URL;
    if (!dbUrl) {
        return { statusCode: 500, body: JSON.stringify({ message: "DB Config Error" }) };
    }
    // 1. Verify Token
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return { statusCode: 401, body: JSON.stringify({ message: "Missing token" }) };
    }
    const token = authHeader.split(" ")[1];
    let userClaims;
    try {
        userClaims = await (0, auth_1.verifyNeonToken)(token);
    }
    catch (e) {
        console.error("Token verification failed:", e);
        return { statusCode: 401, body: JSON.stringify({ message: "Invalid token" }) };
    }
    const { sub: userId, email, name, picture } = userClaims;
    const sql = (0, serverless_1.neon)(dbUrl);
    const db = (0, neon_http_1.drizzle)(sql);
    try {
        // 2. Check if user exists
        const existingUser = await db.select().from(schema.users).where((0, drizzle_orm_1.eq)(schema.users.userId, userId)).limit(1);
        if (existingUser.length > 0) {
            // User exists, return profile
            return {
                statusCode: 200,
                body: JSON.stringify({ user: existingUser[0] }),
            };
        }
        // 3. Create new user
        let username = name || email.split("@")[0];
        let attempts = 0;
        // Ensure unique username
        while (true) {
            try {
                const finalUsername = attempts === 0 ? username : `${username}${Math.floor(Math.random() * 1000)}`;
                const newUser = await db.insert(schema.users).values({
                    userId: userId,
                    email: email,
                    username: finalUsername,
                    isPremiumUser: false
                }).returning();
                return {
                    statusCode: 201,
                    body: JSON.stringify({ user: newUser[0] }),
                };
            }
            catch (e) {
                if (e.code === "23505" && e.detail?.includes("username")) { // Unique constraint violation on username
                    attempts++;
                    if (attempts > 10)
                        throw new Error("Could not generate unique username");
                    continue;
                }
                // If email exists but userId doesn't, that's a problem (should match sub). 
                // But for now assume sub is unique.
                throw e;
            }
        }
    }
    catch (error) {
        console.error("Auth sync error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({ message: "Server error", error: error.message }),
        };
    }
};
exports.handler = handler;
