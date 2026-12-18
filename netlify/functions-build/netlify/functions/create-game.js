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
const boardGenerator_1 = require("../../src/game/boardGenerator");
const defaults_1 = require("../../src/game/defaults");
const createGameSettings_1 = require("./utils/createGameSettings");
const rateLimit_1 = require("./utils/rateLimit");
const types_1 = require("../../src/types");
const nameGenerator_1 = require("./utils/nameGenerator");
const publicId_1 = require("./utils/publicId");
const auth_1 = require("./utils/auth");
const apiTokens_1 = require("./utils/apiTokens");
const db_1 = require("./utils/db");
const entitlement_1 = require("./utils/entitlement");
const rollout_1 = require("./utils/rollout");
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
        console.warn("Authentication failed: Missing or malformed Authorization header.");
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
        (0, apiTokens_1.assertTokenScope)(decoded, "create-game", event.httpMethod || "GET");
        // Neon token might not have username, or it might be in 'name'. 
        // Ideally we fetch from DB if strict, but for game creation name defaults, we can use email or name claim.
        username = decoded.name || decoded.email?.split('@')[0] || `User_${userId.slice(0, 5)}`;
    }
    catch (error) {
        console.warn("Authentication failed: Invalid token.", { error: error.message });
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const rl = (0, rateLimit_1.apiRateLimit)(event, "create-game", 10, userId);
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
        const isTest = event.queryStringParameters?.test === "true";
        // Settings from query string or JSON body; any supplied value
        // must be valid (400 otherwise), omitted values keep defaults.
        let body = {};
        if (event.body) {
            try {
                body = JSON.parse(event.body);
            }
            catch {
                return {
                    statusCode: 400,
                    body: JSON.stringify({ message: "Request body must be valid JSON." }),
                    headers: { "Content-Type": "application/json", ...rl.headers },
                };
            }
        }
        const parsed = (0, createGameSettings_1.parseCreateGameSettings)(event.queryStringParameters, body);
        if (!parsed.ok) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: parsed.message }),
                headers: { "Content-Type": "application/json", ...rl.headers },
            };
        }
        const { gridSize, coinsToWin, maxPlayers, turnDeadlineHours, specialMoves } = parsed.settings;
        const enabledHazards = event.queryStringParameters?.enabledHazards?.split(",") || [...defaults_1.GAME_DEFAULTS.enabledHazards];
        // 2. Generate Board
        const { walls, coins, hazards } = (0, boardGenerator_1.generateBoardElements)(isTest, gridSize, enabledHazards);
        const boardSettings = {
            gridSize,
            walls,
            coins,
            hazards,
            isTest,
            coinsToWin,
            maxPlayers,
            enabledHazards,
            turnSequencing: "INTERLEAVED",
            turnDeadlineHours,
            specialMoves
        };
        // 3. Create Game Record
        let gameId;
        let gameName = "";
        let publicId = "";
        let attempts = 0;
        while (true) {
            try {
                const name = (0, nameGenerator_1.generateGameName)() + (attempts > 5 ? ` ${attempts}` : ""); // Start appending numbers if struggling
                const newGame = await db.insert(schema.games).values({
                    status: 'waiting', publicId: (publicId = (0, publicId_1.generatePublicId)()),
                    currentTurn: 1,
                    settings: JSON.stringify(boardSettings),
                    name: name
                }).returning({ gameId: schema.games.gameId, name: schema.games.name, publicId: schema.games.publicId });
                gameId = newGame[0].gameId;
                gameName = newGame[0].name;
                publicId = newGame[0].publicId || publicId;
                console.log(`[CREATE GAME] New match initialized: ID ${gameId} "${newGame[0].name}" by User ${userId} (${username})`);
                break;
            }
            catch (e) {
                // Check for unique violation on name
                if (e.message?.includes("unique constraint") || e.code === "23505") {
                    attempts++;
                    if (attempts > 20)
                        throw new Error("Failed to generate unique game name");
                    continue;
                }
                throw e;
            }
        }
        // 4. Add Creator as Player 1
        const playerStart = (0, boardGenerator_1.getArenaStartPositions)(gridSize, maxPlayers)[0];
        const initialRobotState = {
            id: "TEMP_ID", // Will be replaced by serial ID on fetch
            userId,
            role: "PLAYER_1",
            team: types_1.Team.PLAYER,
            name: username, // Use username from token
            position: playerStart,
            facing: (0, boardGenerator_1.getFacingTowardCenter)(playerStart, gridSize),
            maxHp: 100,
            currentHp: 100,
            coins: 0,
            color: "cyan",
            skipCommandFlag: false
        };
        await db.insert(schema.gamePlayers).values({
            gameId,
            userId,
            team: "PLAYER_1", // Use descriptive team IDs for multiplayer
            robotState: JSON.stringify(initialRobotState)
        });
        return {
            statusCode: 201,
            body: JSON.stringify({
                message: "Game created successfully.",
                gameId,
                name: gameName,
                publicId,
                status: "waiting",
                settings: { maxPlayers, coinsToWin, gridSize, turnDeadlineHours, specials: specialMoves, specialMoves, enabledHazards },
                appliedSettings: { maxPlayers, coinsToWin, gridSize, turnDeadlineHours, specials: specialMoves },
                gameUrl: `/game/${publicId || gameId}`,
                shareLink: `/game/${publicId || gameId}`,
            }),
            headers: { "Content-Type": "application/json", ...rl.headers },
        };
    }
    catch (error) {
        console.error("Create game error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error creating game.",
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
