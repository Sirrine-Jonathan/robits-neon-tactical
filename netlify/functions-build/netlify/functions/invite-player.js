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
const webhookDispatch_1 = require("./utils/webhookDispatch");
const schema = __importStar(require("../../db/schema"));
const drizzle_orm_1 = require("drizzle-orm");
const auth_1 = require("./utils/auth");
const apiTokens_1 = require("./utils/apiTokens");
const db_1 = require("./utils/db");
const entitlement_1 = require("./utils/entitlement");
const rollout_1 = require("./utils/rollout");
const rateLimit_1 = require("./utils/rateLimit");
const push_1 = require("./utils/push");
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
        const decoded = await (0, auth_1.verifyNeonToken)(token);
        (0, apiTokens_1.assertTokenScope)(decoded, "invite-player", event.httpMethod || "GET");
        requesterId = decoded.userId;
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const rl = (0, rateLimit_1.apiRateLimit)(event, "invite-player", 20, requesterId);
    if (rl.response)
        return rl.response;
    try {
        const db = (0, db_1.getDbClient)();
        const locked = await (0, entitlement_1.lockedResponseIfLocked)(db, requesterId);
        if (locked)
            return locked;
        const rolloutBlocked = (0, rollout_1.rolloutResponseIfDisabled)("multiplayer");
        if (rolloutBlocked)
            return rolloutBlocked;
        const { gameId: rawGameId, targetUserId } = JSON.parse(event.body || "{}");
        const gameId = Number(rawGameId);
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
        const inviteNotification = {
            userId: targetUserId,
            type: "invite",
            title: "Mission Invite",
            message: `Operator ${requesterName} has invited you to join ${game.name || `Game #${gameId}`}.`,
            payload: JSON.stringify({ gameId, inviterId: requesterId }),
        };
        await db.insert(schema.notifications).values(inviteNotification);
        await (0, webhookDispatch_1.dispatchForNotifications)(db, [inviteNotification]);
        await (0, push_1.sendPushToUsers)(db, [targetUserId], "invite", {
            title: "Mission invite",
            body: `${requesterName} invited you to join ${game.name || `Game #${gameId}`}.`,
            url: `/game/${game.publicId || gameId}`,
            tag: `invite-${gameId}`,
        });
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "Invite sent successfully.",
                inviteStatus: "sent",
                gameId,
                targetUserId,
                recipient: { userId: targetUserId, username: targetUser.username },
                invitedUser: { userId: targetUserId, username: targetUser.username },
                game: { gameId, name: game.name, publicId: game.publicId, status: game.status },
                gameUrl: `/game/${game.publicId || gameId}`,
                shareLink: `/game/${game.publicId || gameId}`,
            }),
            headers: { "Content-Type": "application/json", ...rl.headers },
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
