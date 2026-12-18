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
const types_1 = require("../../src/types");
const gameEngine_1 = require("./gameEngine");
const auth_1 = require("./utils/auth");
const apiTokens_1 = require("./utils/apiTokens");
const db_1 = require("./utils/db");
const rateLimit_1 = require("./utils/rateLimit");
const turnDeadline_1 = require("./utils/turnDeadline");
const publicId_1 = require("./utils/publicId");
const s3_1 = require("./utils/s3");
const profileImagesDb_1 = require("./utils/profileImagesDb");
const specials_1 = require("../../src/game/specials");
/** Parse a JSON column; one malformed row must not 500 the game. */
function safeJsonParse(value) {
    if (typeof value !== "string" || !value)
        return null;
    try {
        return JSON.parse(value);
    }
    catch {
        return null;
    }
}
const handler = async (event) => {
    if (event.httpMethod !== "GET") {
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
        (0, apiTokens_1.assertTokenScope)(decoded, "get-game-state", event.httpMethod || "GET");
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const rl = (0, rateLimit_1.apiRateLimit)(event, "get-game-state", 60, userId);
    if (rl.response)
        return rl.response;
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
        // 2. Fetch game details (numeric legacy id or unguessable publicId)
        let game = gameIdParam === 'arcade'
            ? (await db.select().from(schema.games).where((0, drizzle_orm_1.eq)(schema.games.gameId, gameId)).limit(1))[0]
            : await (0, publicId_1.resolveGame)(db, gameIdParam);
        if (game)
            gameId = game.gameId;
        if (!game) {
            console.error(`[GET GAME STATE] Game ${gameId} not found.`);
            return {
                statusCode: 404,
                body: JSON.stringify({ message: "Game not found." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 3. Check if user is a participant (Direct query for efficiency)
        const playerRecord = await db.select().from(schema.gamePlayers).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId), (0, drizzle_orm_1.eq)(schema.gamePlayers.userId, userId))).limit(1);
        const currentUserPlayer = playerRecord[0];
        if (!currentUserPlayer) {
            // Share-link view for non-players (no spectate mode): waiting
            // games show a join prompt; active games show only standings;
            // completed games include full playback history. Current-turn
            // locked moves are never exposed.
            const publicId = await (0, publicId_1.ensurePublicId)(db, game);
            const players = await db.select().from(schema.gamePlayers)
                .where((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId));
            const settings = JSON.parse(game.settings || "{}");
            let history = [];
            if (game.status === 'completed') {
                const rows = await db.select().from(schema.turnResults)
                    .where((0, drizzle_orm_1.eq)(schema.turnResults.gameId, gameId))
                    .orderBy(schema.turnResults.turnNumber);
                history = rows.map((h) => ({
                    turnNumber: h.turnNumber,
                    executionLog: JSON.parse(h.executionLog),
                    movesData: h.movesData ? JSON.parse(h.movesData) : [],
                }));
            }
            return {
                statusCode: 200,
                body: JSON.stringify({
                    spectator: true,
                    gameId: game.gameId,
                    publicId,
                    gameName: game.name,
                    gameStatus: game.status,
                    currentTurn: game.currentTurn,
                    maxPlayers: settings.maxPlayers || 4,
                    specialMoves: (0, specials_1.normalizeSpecialMoves)(settings.specialMoves),
                    gridSize: settings.gridSize || 12,
                    coinsToWin: settings.coinsToWin || 10,
                    players: players.map((p) => {
                        const rs = JSON.parse(p.robotState);
                        return { username: rs.name, coins: rs.coins || 0, team: p.team };
                    }).sort((a, b) => b.coins - a.coins),
                    history,
                }),
                headers: { "Content-Type": "application/json", ...rl.headers },
            };
        }
        console.log(`[GET GAME STATE] User ${userId} viewing Game ${gameId}. Status: ${game.status}`);
        let gamePlayers = await db.select().from(schema.gamePlayers).where((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId));
        // --- PROACTIVE EXECUTION CHECK ---
        // Check if the current turn is actually "ready" but hasn't executed yet.
        let currentTurnMoves = await db.select().from(schema.gameMoves).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gameMoves.gameId, gameId), (0, drizzle_orm_1.eq)(schema.gameMoves.turnNumber, game.currentTurn)));
        const isTimeout = (0, turnDeadline_1.isPastTurnDeadline)(game);
        if ((currentTurnMoves.length === gamePlayers.length || (isTimeout && currentTurnMoves.length > 0)) &&
            (game.status === 'active' || (game.status === 'waiting' && game.currentTurn === 1 && currentTurnMoves.length > 0))) {
            console.log(`[SYNC ${gameId}] Turn ${game.currentTurn} is ready for execution...`);
            const executed = await (0, gameEngine_1.processTurnExecution)(db, gameId, game.currentTurn, gamePlayers, currentTurnMoves);
            if (executed) {
                console.log(`[SYNC ${gameId}] Turn executed successfully.`);
                // Re-fetch the game after execution to get the NEW currentTurn and executionLog
                const refreshedGame = (await db.select().from(schema.games).where((0, drizzle_orm_1.eq)(schema.games.gameId, gameId)).limit(1))[0];
                if (refreshedGame) {
                    game = refreshedGame;
                    gamePlayers = await db.select().from(schema.gamePlayers).where((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId));
                    currentTurnMoves = await db.select().from(schema.gameMoves).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gameMoves.gameId, gameId), (0, drizzle_orm_1.eq)(schema.gameMoves.turnNumber, game.currentTurn)));
                }
            }
        }
        // ---------------------------------
        const hasLockedMoves = currentTurnMoves.some(m => m.playerId === currentUserPlayer.id);
        const userMovesData = currentTurnMoves.find(m => m.playerId === currentUserPlayer.id);
        const lockedMoves = userMovesData ? safeJsonParse(userMovesData.moves) : null;
        // Map lock status for all players to display in Scoreboard
        const playerLockStatus = currentTurnMoves.map(m => ({
            playerId: m.playerId.toString(),
            lockedAt: m.lockedAt
        }));
        // 4. Construct BattleState
        let gameSettings = {};
        try {
            gameSettings = JSON.parse(game.settings || "{}");
        }
        catch {
            gameSettings = {};
        }
        // Profile images for robot backgrounds (preset pattern, else
        // avatar, else solid on the client). One lookup for all human players.
        const humanIds = [...new Set(gamePlayers.map(p => p.userId).filter(Boolean))];
        // Cosmetic enrichment must fail soft: a profile/pattern lookup error
        // degrades to solid robots, never 500s the whole game state.
        const imageUrlsByUser = new Map();
        let robotShapesByUser = new Map();
        let patternStylesByUser = new Map();
        try {
            const imageCols = await (0, profileImagesDb_1.fetchProfileImageColumns)(db, humanIds);
            await Promise.all(humanIds.map(async (id) => {
                imageUrlsByUser.set(id, await (0, s3_1.profileImageUrls)(imageCols.byUser.get(id)));
            }));
            robotShapesByUser = await (0, profileImagesDb_1.fetchRobotShapes)(db, humanIds);
            patternStylesByUser = await (0, profileImagesDb_1.fetchPatternStyles)(db, humanIds);
        }
        catch (e) {
            console.error('get-game-state profile enrichment failed, continuing without it', e);
        }
        // Convert robot states from JSON string to object
        const robots = gamePlayers.map(p => {
            const robotState = safeJsonParse(p.robotState) ?? {};
            return {
                ...robotState,
                id: p.id.toString(), // Always use game_players.id as the canonical ID
                dbId: p.id,
                userId: p.userId || undefined,
                name: robotState.name ? robotState.name : `Robot ${p.id}`,
                role: p.team,
                ...(p.userId ? imageUrlsByUser.get(p.userId) : undefined),
                robotShape: p.userId ? robotShapesByUser.get(p.userId) ?? null : null,
                ...(p.userId ? patternStylesByUser.get(p.userId) : undefined),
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
            coinsToWin: gameSettings.coinsToWin || 10,
            turn: types_1.Team.PLAYER, // Always PLAYER in programming phase for the current user
            phase: "PROGRAMMING", // Always start in programming phase when loading
            isThinking: false,
            playerRobot: playerRobot,
            enemies: enemies,
            walls: gameSettings.walls,
            coins: gameSettings.coins,
            hazards: gameSettings.hazards,
            turnCount: game.currentTurn,
            turnSequencing: "INTERLEAVED",
            specialMoves: (0, specials_1.normalizeSpecialMoves)(gameSettings.specialMoves),
            bullets: gameSettings.bullets || [],
            mines: gameSettings.mines || [],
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
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.notifications.type, "invite"), (0, drizzle_orm_1.or)((0, drizzle_orm_1.like)(schema.notifications.payload, `%"gameId":${gameId}%`), (0, drizzle_orm_1.like)(schema.notifications.payload, `%"gameId":"${gameId}"%`))));
        // Filter out users who have already joined
        const joinedUserIds = new Set(gamePlayers.map(p => p.userId).filter(id => id !== null));
        const outstandingInvites = invites.filter(i => !joinedUserIds.has(i.userId));
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "Game state fetched successfully.",
                gameState: battleState,
                gameId: game.gameId,
                publicId: await (0, publicId_1.ensurePublicId)(db, game),
                gameName: game.name,
                gameStatus: game.status,
                isSingleplayer: game.isSingleplayer,
                hasLockedMoves: hasLockedMoves,
                lockedMoves: lockedMoves,
                playerLockStatus: playerLockStatus,
                outstandingInvites: outstandingInvites.map(i => i.username), // Return list of usernames
                currentTurn: game.currentTurn,
                maxPlayers: gameSettings.maxPlayers || 10,
                rematch: gameSettings.rematchOf ? {
                    of: gameSettings.rematchOf,
                    optIns: gameSettings.rematchOptIns || [],
                    playerUserIds: gamePlayers.map((p) => p.userId),
                } : null,
                executionLog: game.executionLog ? JSON.parse(game.executionLog) : null,
                history: history.map(h => ({
                    turnNumber: h.turnNumber,
                    executionLog: JSON.parse(h.executionLog),
                    movesData: h.movesData ? JSON.parse(h.movesData) : []
                }))
            }),
            headers: { "Content-Type": "application/json", ...rl.headers },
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
