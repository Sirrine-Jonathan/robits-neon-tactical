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
const schema = __importStar(require("../../db/schema"));
const drizzle_orm_1 = require("drizzle-orm");
const auth_1 = require("./utils/auth");
const db_1 = require("./utils/db");
const rateLimit_1 = require("./utils/rateLimit");
const entitlement_1 = require("./utils/entitlement");
const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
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
        return { statusCode: 401, body: JSON.stringify({ message: "Invalid token", error: e.message || e }) };
    }
    const { sub: userId, email, name } = userClaims;
    const rl = (0, rateLimit_1.apiRateLimit)(event, "auth-sync", 20, userId);
    if (rl.response)
        return rl.response;
    try {
        const db = (0, db_1.getDbClient)();
        // 2. Check if user exists
        const existingUser = await db.select().from(schema.users).where((0, drizzle_orm_1.eq)(schema.users.userId, userId)).limit(1);
        if (existingUser.length > 0) {
            // Keep the mirrored email in step with Neon Auth after a
            // completed email change. A unique-email conflict means the
            // new address belongs to another row; keep the old mirror
            // rather than failing sign-in.
            let profile = existingUser[0];
            if (email && profile.email !== email) {
                try {
                    const updated = await db.update(schema.users)
                        .set({ email, updatedAt: new Date() })
                        .where((0, drizzle_orm_1.eq)(schema.users.userId, userId))
                        .returning();
                    if (updated[0])
                        profile = updated[0];
                }
                catch (e) {
                    if (e.code !== "23505")
                        throw e;
                    console.error("Email mirror update skipped (address in use).");
                }
            }
            const entitlement = await (0, entitlement_1.fetchEntitlement)(db, userId);
            return {
                statusCode: 200,
                body: JSON.stringify({ user: { ...profile, accountUnlocked: entitlement.unlocked, unlockGateEnabled: entitlement.gateEnabled } }),
                headers: { "Content-Type": "application/json", ...rl.headers },
            };
        }
        // 3. A still-valid JWT from a deleted account must not resurrect
        // a profile: only create when the Neon Auth user still exists.
        try {
            const authRows = await db.execute((0, drizzle_orm_1.sql) `SELECT 1 AS hit FROM neon_auth."user" WHERE id = ${userId}::uuid LIMIT 1`);
            const rows = Array.isArray(authRows) ? authRows : authRows?.rows ?? [];
            if (rows.length === 0) {
                return {
                    statusCode: 401,
                    body: JSON.stringify({ message: "Account no longer exists." }),
                    headers: { "Content-Type": "application/json" },
                };
            }
        }
        catch (e) {
            // Pre-Neon-Auth-schema databases: fall through to creation.
            if ((e?.code ?? e?.cause?.code) !== "42P01")
                throw e;
        }
        // 4. Create new user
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
                // New accounts start locked when the unlock gate is on
                // (arcade/tutorial free); created while it is off, they are
                // grandfathered. API/WebMCP signups sync through here too.
                await (0, entitlement_1.markNewAccountEntitlement)(db, userId);
                const entitlement = await (0, entitlement_1.fetchEntitlement)(db, userId);
                return {
                    statusCode: 201,
                    body: JSON.stringify({ user: { ...newUser[0], accountUnlocked: entitlement.unlocked, unlockGateEnabled: entitlement.gateEnabled } }),
                    headers: { "Content-Type": "application/json", ...rl.headers },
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
