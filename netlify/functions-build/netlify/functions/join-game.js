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
const apiTokens_1 = require("./utils/apiTokens");
const db_1 = require("./utils/db");
const entitlement_1 = require("./utils/entitlement");
const rollout_1 = require("./utils/rollout");
const rateLimit_1 = require("./utils/rateLimit");
const boardGenerator_1 = require("../../src/game/boardGenerator");
const types_1 = require("../../src/types");
const constants_1 = require("../../constants"); // Import constants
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
    let username;
    try {
        const decoded = await (0, auth_1.verifyNeonToken)(token);
        userId = decoded.userId;
        (0, apiTokens_1.assertTokenScope)(decoded, "join-game", event.httpMethod || "GET");
        username = decoded.name || decoded.email?.split('@')[0] || `User_${userId.slice(0, 5)}`;
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const rl = (0, rateLimit_1.apiRateLimit)(event, "join-game", 20, userId);
    if (rl.response)
        return rl.response;
    try {
        const db = (0, db_1.getDbClient)();
        const locked = await (0, entitlement_1.lockedResponseIfLocked)(db, userId);
        if (locked)
            return locked;
        const rolloutBlocked = (0, rollout_1.rolloutResponseIfDisabled)("multiplayer");
        if (rolloutBlocked)
            return rolloutBlocked;
        // Username may have changed since the JWT was issued; the users
        // table is authoritative for robotState.name.
        try {
            const me = (await db.select().from(schema.users)
                .where((0, drizzle_orm_1.eq)(schema.users.userId, userId)).limit(1))[0];
            if (me?.username)
                username = me.username;
        }
        catch { /* fall back to JWT claim */ }
        const { gameId } = JSON.parse(event.body || "{}");
        if (!gameId) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Game ID is required." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 2. Check game status and player count
        const game = (await db
            .select()
            .from(schema.games)
            .where((0, drizzle_orm_1.eq)(schema.games.gameId, gameId))
            .limit(1))[0];
        if (!game) {
            return {
                statusCode: 404,
                body: JSON.stringify({ message: "Game not found." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        let currentGridSize = constants_1.GRID_SIZE;
        let maxPlayers = constants_1.MAX_PLAYERS;
        try {
            const settings = JSON.parse(game.settings || "{}");
            if (settings.gridSize)
                currentGridSize = settings.gridSize;
            if (settings.maxPlayers)
                maxPlayers = settings.maxPlayers;
        }
        catch (e) { }
        if (game.status !== "waiting") {
            return {
                statusCode: 400,
                body: JSON.stringify({
                    message: `Game is not in 'waiting' status. Current status: ${game.status}`,
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const playersInGame = await db
            .select()
            .from(schema.gamePlayers)
            .where((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId));
        if (playersInGame.length >= maxPlayers) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Game is full." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        if (playersInGame.some((p) => p.userId === userId)) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "You have already joined this game." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 3. Add user as a player
        const startPositions = (0, boardGenerator_1.getArenaStartPositions)(currentGridSize, maxPlayers);
        const playerColors = constants_1.PLAYER_COLORS.map(c => c.name);
        const playerIndex = playersInGame.length;
        const initialRobotState = {
            id: "TEMP_ID", // Will be replaced by serial ID on fetch
            userId,
            role: `PLAYER_${playerIndex + 1}`,
            team: types_1.Team.PLAYER,
            name: username, // Use username from token
            position: startPositions[playerIndex],
            facing: (0, boardGenerator_1.getFacingTowardCenter)(startPositions[playerIndex], currentGridSize),
            maxHp: 100,
            currentHp: 100,
            coins: 0,
            color: playerColors[playerIndex],
            skipCommandFlag: false,
        };
        await db.insert(schema.gamePlayers).values({
            gameId,
            userId,
            team: `PLAYER_${playerIndex + 1}`,
            robotState: JSON.stringify(initialRobotState),
        });
        console.log(`[JOIN GAME] User ${userId} (${username}) joined Match ${gameId}. Slot: ${playerIndex + 1}`);
        // Joining a rematch lobby counts as opting in, so invited
        // friends are not kicked at start for missing a second click.
        try {
            const settings = JSON.parse(game.settings || "{}");
            if (settings.rematchOf) {
                await db.execute((0, drizzle_orm_1.sql) `
          UPDATE games SET settings = jsonb_set(
            settings::jsonb, '{rematchOptIns}',
            (SELECT COALESCE(jsonb_agg(DISTINCT v), '[]'::jsonb)
             FROM jsonb_array_elements_text(
               COALESCE(settings::jsonb->'rematchOptIns', '[]'::jsonb) || to_jsonb(${userId}::text)
             ) AS v)
          )::text WHERE game_id = ${gameId}`);
            }
        }
        catch { /* opt-in button remains as fallback */ }
        // 4. Note: Game status is no longer automatically set to 'active'.
        // The host must start the game manually.
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: `Successfully joined game ${gameId}.`,
                gameId,
            }),
            headers: { "Content-Type": "application/json", ...rl.headers },
        };
    }
    catch (error) {
        console.error("Join game error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error joining game.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
