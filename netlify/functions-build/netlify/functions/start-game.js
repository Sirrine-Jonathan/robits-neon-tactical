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
const schema = __importStar(require("../../db/schema.js"));
const drizzle_orm_1 = require("drizzle-orm");
const auth_1 = require("./utils/auth");
const apiTokens_1 = require("./utils/apiTokens");
const db_1 = require("./utils/db");
const entitlement_1 = require("./utils/entitlement");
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
    let userId;
    try {
        const decoded = await (0, auth_1.verifyNeonToken)(token);
        userId = decoded.userId;
        (0, apiTokens_1.assertTokenScope)(decoded, "start-game", event.httpMethod || "GET");
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const rl = (0, rateLimit_1.apiRateLimit)(event, "start-game", 10, userId);
    if (rl.response)
        return rl.response;
    try {
        const db = (0, db_1.getDbClient)();
        const locked = await (0, entitlement_1.lockedResponseIfLocked)(db, userId);
        if (locked)
            return locked;
        const { gameId } = JSON.parse(event.body || "{}");
        if (!gameId) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Game ID is required." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 2. Fetch game and check if user is host (PLAYER_1)
        const game = (await db.select().from(schema.games).where((0, drizzle_orm_1.eq)(schema.games.gameId, gameId)).limit(1))[0];
        if (!game) {
            return { statusCode: 404, body: JSON.stringify({ message: "Game not found." }) };
        }
        if (game.status !== "waiting") {
            return { statusCode: 400, body: JSON.stringify({ message: "Game is already started or finished." }) };
        }
        const players = await db.select().from(schema.gamePlayers).where((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId));
        const host = players.find(p => p.team === "PLAYER_1" && p.userId === userId);
        if (!host) {
            return { statusCode: 403, body: JSON.stringify({ message: "Forbidden. Only the host can start the game." }) };
        }
        // Rematch lobbies: only opted-in players play. Starting removes
        // everyone who never opted in; at least 2 must be in.
        const gameSettings = JSON.parse(game.settings || "{}");
        let startingPlayers = players;
        if (gameSettings.rematchOf) {
            const optIns = gameSettings.rematchOptIns || [];
            startingPlayers = players.filter(p => p.userId && optIns.includes(p.userId));
            if (startingPlayers.length < 2) {
                return { statusCode: 400, body: JSON.stringify({ message: "At least 2 operators must opt in to the rematch before starting." }) };
            }
            const startingIds = new Set(startingPlayers.map(p => p.id));
            const kicked = players.filter(p => !startingIds.has(p.id));
            for (const p of kicked) {
                await db.delete(schema.gamePlayers).where((0, drizzle_orm_1.eq)(schema.gamePlayers.id, p.id));
            }
        }
        else if (players.length < 2) {
            return { statusCode: 400, body: JSON.stringify({ message: "At least 2 players are required to start." }) };
        }
        // 3. Update game status to active and set lastTurnAt
        await db.update(schema.games).set({
            status: "active",
            lastTurnAt: new Date()
        }).where((0, drizzle_orm_1.eq)(schema.games.gameId, gameId));
        // 4. Notify all players
        const notificationValues = startingPlayers
            .filter(p => p.userId !== null)
            .map(p => ({
            userId: p.userId,
            type: "game_start",
            title: "Mission Initialized",
            message: `Game #${gameId} has started! Deploy your logic.`,
            payload: JSON.stringify({ gameId }),
        }));
        if (notificationValues.length > 0) {
            await db.insert(schema.notifications).values(notificationValues);
            await (0, webhookDispatch_1.dispatchForNotifications)(db, notificationValues);
        }
        await (0, push_1.sendPushToUsers)(db, startingPlayers.filter(p => p.userId && p.userId !== userId).map(p => p.userId), "game_start", {
            title: "Mission initialized",
            body: `${game.name || `Game #${gameId}`} has started. Deploy your logic.`,
            url: `/game/${game.publicId || gameId}`,
            tag: `game-start-${gameId}`,
        });
        return {
            statusCode: 200,
            body: JSON.stringify({ message: "Game started successfully.", gameId }),
            headers: { "Content-Type": "application/json", ...rl.headers },
        };
    }
    catch (error) {
        console.error("Start game error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({ message: "Internal Server Error starting game.", error: error.message }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
