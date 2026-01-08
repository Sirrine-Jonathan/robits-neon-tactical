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
const types_1 = require("../../types"); // Import RobotState etc. from root types.ts
const constants_1 = require("../../constants"); // Import GRID_SIZE
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = (0, serverless_1.neon)(process.env.NETLIFY_DATABASE_URL);
const db = (0, neon_http_1.drizzle)(sql, { schema });
const JWT_SECRET = process.env.JWT_SECRET;
// Max players allowed in a game (increased to 4)
const MAX_PLAYERS = 4;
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
        if (!JWT_SECRET)
            throw new Error("JWT Secret missing");
        const decoded = jsonwebtoken_1.default.verify(token, JWT_SECRET);
        userId = decoded.userId;
        username = decoded.username;
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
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
        if (playersInGame.length >= MAX_PLAYERS) {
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
        // Define starting positions for up to 4 players
        const startPositions = [
            { x: 0, y: 0 },
            { x: constants_1.GRID_SIZE - 1, y: constants_1.GRID_SIZE - 1 },
            { x: constants_1.GRID_SIZE - 1, y: 0 },
            { x: 0, y: constants_1.GRID_SIZE - 1 }
        ];
        const playerColors = ["cyan", "fuchsia", "orange", "purple"];
        const playerFacings = [types_1.Direction.SOUTH, types_1.Direction.NORTH, types_1.Direction.SOUTH, types_1.Direction.NORTH];
        const playerIndex = playersInGame.length;
        const initialRobotState = {
            id: "TEMP_ID", // Will be replaced by serial ID on fetch
            team: types_1.Team.PLAYER,
            name: username, // Use username from token
            position: startPositions[playerIndex],
            facing: playerFacings[playerIndex],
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
        // 4. Note: Game status is no longer automatically set to 'active'.
        // The host must start the game manually.
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: `Successfully joined game ${gameId}.`,
                gameId,
            }),
            headers: { "Content-Type": "application/json" },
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
