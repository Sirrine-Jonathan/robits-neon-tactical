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
const types_1 = require("../../types");
const gameEngine_1 = require("./gameEngine");
const auth_1 = require("./utils/auth");
const db_1 = require("./utils/db");
const handler = async (event) => {
    if (event.httpMethod !== "GET") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    // 1. Authentication
    const authHeader = event.headers.authorization;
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
        // Extract gameId from path parameters
        const pathParts = event.path.split('/');
        const gameIdParam = pathParts[pathParts.length - 1]; // Assuming /get-game-state/{gameId}
        let gameId;
        if (gameIdParam === 'arcade') {
            // Find active singleplayer game for this user
            const activeGame = await db.query.games.findFirst({
                where: (0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.games.ownerId, userId), (0, drizzle_orm_1.eq)(schema.games.isSingleplayer, true), (0, drizzle_orm_1.eq)(schema.games.status, 'active'))
            });
            if (!activeGame) {
                return {
                    statusCode: 404,
                    body: JSON.stringify({ message: "No active arcade game found." }),
                    headers: { "Content-Type": "application/json" },
                };
            }
            gameId = activeGame.gameId;
        }
        else {
            gameId = parseInt(gameIdParam);
        }
        if (isNaN(gameId)) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Invalid Game ID provided." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 2. Fetch game details
        let game = (await db.select().from(schema.games).where((0, drizzle_orm_1.eq)(schema.games.gameId, gameId)).limit(1))[0];
        if (!game) {
            return {
                statusCode: 404,
                body: JSON.stringify({ message: "Game not found." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 3. Check if user is a participant
        const gamePlayers = await db
            .select({
            id: schema.gamePlayers.id,
            userId: schema.gamePlayers.userId,
            team: schema.gamePlayers.team,
            robotState: schema.gamePlayers.robotState,
            customColor: schema.users.robotColor,
            customShape: schema.users.robotShape,
            customSymbol: schema.users.robotSymbol,
            username: schema.users.username
        })
            .from(schema.gamePlayers)
            .leftJoin(schema.users, (0, drizzle_orm_1.eq)(schema.gamePlayers.userId, schema.users.userId))
            .where((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId));
        const currentUserPlayer = gamePlayers.find(p => p.userId === userId);
        if (!currentUserPlayer) {
            return {
                statusCode: 403,
                body: JSON.stringify({ message: "Forbidden. You are not a player in this game." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // --- PROACTIVE EXECUTION CHECK ---
        // Check if the current turn is actually "ready" but hasn't executed yet.
        const currentTurnMoves = await db.select().from(schema.gameMoves).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gameMoves.gameId, gameId), (0, drizzle_orm_1.eq)(schema.gameMoves.turnNumber, game.currentTurn)));
        const hasLockedMoves = currentTurnMoves.some(m => m.playerId === currentUserPlayer.id);
        const userMovesData = currentTurnMoves.find(m => m.playerId === currentUserPlayer.id);
        const lockedMoves = userMovesData ? JSON.parse(userMovesData.moves) : null;
        // Map lock status for all players to display in Scoreboard
        const playerLockStatus = currentTurnMoves.map(m => ({
            playerId: m.playerId.toString(),
            lockedAt: m.lockedAt
        }));
        const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
        const now = new Date();
        const isTimeout = (now.getTime() - new Date(game.lastTurnAt).getTime()) > TWENTY_FOUR_HOURS;
        // Convert gamePlayers back to the format processTurnExecution expects if necessary, 
        // but processTurnExecution needs the full objects from the table.
        // Re-fetch raw players for the engine to be safe and simple.
        const rawGamePlayers = await db.select().from(schema.gamePlayers).where((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId));
        if ((currentTurnMoves.length === gamePlayers.length || isTimeout) &&
            (game.status === 'active' || (game.status === 'waiting' && game.currentTurn === 1 && currentTurnMoves.length > 0))) {
            console.log(`[SYNC ${gameId}] Turn ${game.currentTurn} is ready for execution...`);
            const executed = await (0, gameEngine_1.processTurnExecution)(db, gameId, game.currentTurn, rawGamePlayers, currentTurnMoves);
            if (executed) {
                console.log(`[SYNC ${gameId}] Turn executed successfully.`);
                // Re-fetch the game after execution to get the NEW currentTurn and executionLog
                game = (await db.select().from(schema.games).where((0, drizzle_orm_1.eq)(schema.games.gameId, gameId)).limit(1))[0];
            }
        }
        // ---------------------------------
        // 4. Construct BattleState
        const gameSettings = JSON.parse(game.settings); // Assuming settings are JSON string
        // Convert robot states from JSON string to object
        const robots = gamePlayers.map(p => {
            const robotState = JSON.parse(p.robotState);
            return {
                ...robotState,
                id: p.id.toString(), // Always use game_players.id as the canonical ID
                userId: p.userId,
                role: p.team,
                // Override with latest customization if available
                color: p.customColor || robotState.color,
                shape: p.customShape || robotState.shape,
                symbol: p.customSymbol || robotState.symbol,
                name: p.username || robotState.name
            };
        });
        const playerRobotRaw = robots.find(r => r.userId === userId);
        if (!playerRobotRaw) {
            return {
                statusCode: 500,
                body: JSON.stringify({ message: "Error: Current user's robot not found in game players." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const playerRobot = { ...playerRobotRaw, team: types_1.Team.PLAYER };
        const enemies = robots
            .filter(r => r.userId !== userId) // This will include bots where userId is null
            .map(r => ({
            ...r,
            team: types_1.Team.ENEMY
        }));
        const battleState = {
            gridSize: gameSettings.gridSize,
            turn: types_1.Team.PLAYER, // Always PLAYER in programming phase for the current user
            phase: "PROGRAMMING", // Always start in programming phase when loading
            isThinking: false,
            playerRobot: playerRobot,
            enemies: enemies,
            walls: gameSettings.walls,
            coins: gameSettings.coins,
            hazards: gameSettings.hazards,
            turnCount: game.currentTurn,
            isTest: gameSettings.isTest
        };
        // 5. Fetch full match history
        const history = await db.select({
            turnNumber: schema.turnResults.turnNumber,
            executionLog: schema.turnResults.executionLog,
            movesData: schema.turnResults.movesData
        })
            .from(schema.turnResults)
            .where((0, drizzle_orm_1.eq)(schema.turnResults.gameId, gameId))
            .orderBy(schema.turnResults.turnNumber);
        // 6. Fetch outstanding invites
        // We look for notifications with type 'invite' and payload containing the gameId
        // And ensure the user is NOT already in the game
        const invites = await db.select({
            username: schema.users.username,
            userId: schema.notifications.userId
        })
            .from(schema.notifications)
            .leftJoin(schema.users, (0, drizzle_orm_1.eq)(schema.notifications.userId, schema.users.userId))
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.notifications.type, "invite"), (0, drizzle_orm_1.like)(schema.notifications.payload, `%"gameId":${gameId}%`)));
        // Filter out users who have already joined
        const joinedUserIds = new Set(gamePlayers.map(p => p.userId).filter(id => id !== null));
        const outstandingInvites = invites.filter(i => !joinedUserIds.has(i.userId));
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "Game state fetched successfully.",
                gameState: battleState,
                gameId: game.gameId,
                gameName: game.name,
                gameStatus: game.status,
                isSingleplayer: game.isSingleplayer,
                hasLockedMoves: hasLockedMoves,
                lockedMoves: lockedMoves,
                playerLockStatus: playerLockStatus,
                outstandingInvites: outstandingInvites.map(i => i.username), // Return list of usernames
                currentTurn: game.currentTurn,
                executionLog: game.executionLog ? JSON.parse(game.executionLog) : null,
                history: history.map(h => ({
                    turnNumber: h.turnNumber,
                    executionLog: JSON.parse(h.executionLog),
                    movesData: h.movesData ? JSON.parse(h.movesData) : []
                }))
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Get game state error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error fetching game state.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
