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
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = (0, serverless_1.neon)(process.env.NETLIFY_DATABASE_URL);
const db = (0, neon_http_1.drizzle)(sql, { schema });
const JWT_SECRET = process.env.JWT_SECRET;
const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    // 1. Authentication
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Missing token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const token = authHeader.split(" ")[1];
    let requesterId;
    try {
        if (!JWT_SECRET)
            throw new Error("JWT Secret missing");
        const decoded = jsonwebtoken_1.default.verify(token, JWT_SECRET);
        requesterId = decoded.userId;
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const { gameId, targetUserId } = JSON.parse(event.body || "{}");
        if (!gameId || !targetUserId) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "gameId and targetUserId are required." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 2. Verify Requester is in the game (and game exists)
        // We check if the user is a player in the game.
        // Also optional: Check if game is in 'waiting' state? Usually you only invite when waiting.
        const requesterParticipation = await db.query.gamePlayers.findFirst({
            where: (0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId), (0, drizzle_orm_1.eq)(schema.gamePlayers.userId, requesterId))
        });
        if (!requesterParticipation) {
            return {
                statusCode: 403,
                body: JSON.stringify({ message: "You must be in the game to invite others." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const game = await db.query.games.findFirst({
            where: (0, drizzle_orm_1.eq)(schema.games.gameId, gameId),
        });
        if (!game || game.status !== 'waiting') {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Game not found or not in waiting state." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 3. Verify Target User exists
        const targetUser = await db.query.users.findFirst({
            where: (0, drizzle_orm_1.eq)(schema.users.userId, targetUserId),
        });
        if (!targetUser) {
            return {
                statusCode: 404,
                body: JSON.stringify({ message: "Target user not found." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 4. Check if target is ALREADY in the game
        const targetParticipation = await db.query.gamePlayers.findFirst({
            where: (0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId), (0, drizzle_orm_1.eq)(schema.gamePlayers.userId, targetUserId))
        });
        if (targetParticipation) {
            return {
                statusCode: 409,
                body: JSON.stringify({ message: "User is already in the game." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 5. Create Notification
        const requesterName = (await db.query.users.findFirst({
            where: (0, drizzle_orm_1.eq)(schema.users.userId, requesterId),
            columns: { username: true }
        }))?.username || "Unknown Operator";
        await db.insert(schema.notifications).values({
            userId: targetUserId,
            type: "invite",
            title: "Mission Invite",
            message: `Operator ${requesterName} has invited you to join ${game.name || `Game #${gameId}`}.`,
            payload: JSON.stringify({ gameId, inviterId: requesterId }),
        });
        return {
            statusCode: 200,
            body: JSON.stringify({ message: "Invite sent successfully." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Invite player error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error inviting player.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
