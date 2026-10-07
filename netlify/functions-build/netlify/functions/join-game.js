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
        username = decoded.name || decoded.email?.split('@')[0] || "Unknown";
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const db = (0, db_1.getDbClient)();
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
        // Define starting positions for up to 10 players based on currentGridSize
        const startPositions = [
            { x: 0, y: 0 },
            { x: currentGridSize - 1, y: currentGridSize - 1 },
            { x: currentGridSize - 1, y: 0 },
            { x: 0, y: currentGridSize - 1 },
            { x: Math.floor(currentGridSize / 2) - 1, y: 0 },
            { x: Math.floor(currentGridSize / 2), y: currentGridSize - 1 },
            { x: 0, y: Math.floor(currentGridSize / 2) - 1 },
            { x: currentGridSize - 1, y: Math.floor(currentGridSize / 2) },
            { x: Math.min(2, currentGridSize - 1), y: 0 },
            { x: Math.max(0, currentGridSize - 3), y: currentGridSize - 1 }
        ];
        const playerColors = constants_1.PLAYER_COLORS.map(c => c.name);
        const playerFacings = [
            types_1.Direction.SOUTH, types_1.Direction.NORTH, types_1.Direction.SOUTH, types_1.Direction.NORTH,
            types_1.Direction.SOUTH, types_1.Direction.NORTH, types_1.Direction.EAST, types_1.Direction.WEST,
            types_1.Direction.SOUTH, types_1.Direction.NORTH
        ];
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
