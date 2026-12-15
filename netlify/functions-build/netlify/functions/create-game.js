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
const boardGenerator_1 = require("../../src/game/boardGenerator");
const constants_1 = require("../../constants");
const types_1 = require("../../src/types");
const nameGenerator_1 = require("./utils/nameGenerator");
const auth_1 = require("./utils/auth");
const db_1 = require("./utils/db");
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
        // Neon token might not have username, or it might be in 'name'. 
        // Ideally we fetch from DB if strict, but for game creation name defaults, we can use email or name claim.
        username = decoded.name || decoded.email?.split('@')[0] || "Unknown";
    }
    catch (error) {
        console.warn("Authentication failed: Invalid token.", { error: error.message });
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const db = (0, db_1.getDbClient)();
        const isTest = event.queryStringParameters?.test === "true";
        let gridSize = constants_1.GRID_SIZE;
        if (event.queryStringParameters?.gridSize) {
            gridSize = parseInt(event.queryStringParameters.gridSize);
        }
        const enabledHazards = event.queryStringParameters?.enabledHazards?.split(",") || undefined;
        // 2. Generate Board
        const { walls, coins, hazards } = (0, boardGenerator_1.generateBoardElements)(isTest, gridSize, enabledHazards);
        // Check for coinsToWin in body or query params
        let coinsToWin = 10;
        try {
            const body = JSON.parse(event.body || "{}");
            if (body.coinsToWin)
                coinsToWin = parseInt(body.coinsToWin);
        }
        catch (e) { }
        if (event.queryStringParameters?.coinsToWin) {
            coinsToWin = parseInt(event.queryStringParameters.coinsToWin);
        }
        let maxPlayers = 10;
        if (event.queryStringParameters?.maxPlayers) {
            maxPlayers = parseInt(event.queryStringParameters.maxPlayers);
        }
        const boardSettings = {
            gridSize,
            walls,
            coins,
            hazards,
            isTest,
            coinsToWin,
            maxPlayers,
            enabledHazards,
            turnSequencing: event.queryStringParameters?.turnSequencing === "INTERLEAVED" ? "INTERLEAVED" : "SEQUENTIAL"
        };
        // 3. Create Game Record
        let gameId;
        let attempts = 0;
        while (true) {
            try {
                const name = (0, nameGenerator_1.generateGameName)() + (attempts > 5 ? ` ${attempts}` : ""); // Start appending numbers if struggling
                const newGame = await db.insert(schema.games).values({
                    status: 'waiting',
                    currentTurn: 1,
                    settings: JSON.stringify(boardSettings),
                    name: name
                }).returning({ gameId: schema.games.gameId, name: schema.games.name });
                gameId = newGame[0].gameId;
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
                gameId: gameId,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Create game error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error creating game.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
