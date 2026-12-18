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
const rateLimit_1 = require("./utils/rateLimit");
const s3_1 = require("./utils/s3");
const profileImagesDb_1 = require("./utils/profileImagesDb");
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
        (0, apiTokens_1.assertTokenScope)(decoded, "get-profile-stats", event.httpMethod || "GET");
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const rl = (0, rateLimit_1.apiRateLimit)(event, "get-profile-stats", 30, userId);
    if (rl.response)
        return rl.response;
    try {
        const db = (0, db_1.getDbClient)();
        // 2. Determine Target User
        const targetUsername = event.queryStringParameters?.username;
        let targetUserId = userId;
        let targetUserProfile;
        if (targetUsername) {
            targetUserProfile = await db.query.users.findFirst({
                where: (0, drizzle_orm_1.eq)(schema.users.username, targetUsername),
                columns: {
                    userId: true,
                    username: true,
                    createdAt: true,
                    usernameChangedAt: true,
                },
            });
            if (!targetUserProfile) {
                return {
                    statusCode: 404,
                    body: JSON.stringify({ message: "User not found." }),
                    headers: { "Content-Type": "application/json" },
                };
            }
            targetUserId = targetUserProfile.userId;
        }
        else {
            targetUserProfile = await db.query.users.findFirst({
                where: (0, drizzle_orm_1.eq)(schema.users.userId, userId),
                columns: {
                    userId: true,
                    username: true,
                    createdAt: true,
                    usernameChangedAt: true,
                },
            });
            if (!targetUserProfile) {
                return {
                    statusCode: 404,
                    body: JSON.stringify({ message: "User not found." }),
                    headers: { "Content-Type": "application/json" },
                };
            }
        }
        const imageCols = await (0, profileImagesDb_1.fetchProfileImageColumns)(db, [targetUserId]);
        const imageUrls = await (0, s3_1.profileImageUrls)(imageCols.byUser.get(targetUserId));
        const robotShape = (await (0, profileImagesDb_1.fetchRobotShapes)(db, [targetUserId])).get(targetUserId) ?? null;
        const patternStyle = (await (0, profileImagesDb_1.fetchPatternStyles)(db, [targetUserId])).get(targetUserId) ?? { patternScale: null, patternBg: null, patternFg: null };
        // 3. Fetch all games user is/was in
        const userParticipations = await db.query.gamePlayers.findMany({
            where: (0, drizzle_orm_1.eq)(schema.gamePlayers.userId, targetUserId),
        });
        const userGameIds = userParticipations.map(p => p.gameId);
        if (userGameIds.length === 0) {
            return {
                statusCode: 200,
                body: JSON.stringify({
                    joinedAt: targetUserProfile.createdAt,
                    username: targetUserProfile.username,
                    ...imageUrls,
                    robotShape,
                    ...patternStyle,
                    profileImageColumnsAvailable: imageCols.available,
                    nextUsernameChangeAt: targetUserId === userId && targetUserProfile.usernameChangedAt
                        ? new Date(new Date(targetUserProfile.usernameChangedAt).getTime() + 10 * 24 * 3600000).toISOString()
                        : null,
                    stats: {
                        totalGames: 0,
                        gamesWon: 0,
                        activeGamesCount: 0,
                    },
                    gameHistory: [],
                }),
                headers: { "Content-Type": "application/json", ...rl.headers },
            };
        }
        // 4. Fetch the games details
        const userGames = await db.query.games.findMany({
            where: (0, drizzle_orm_1.inArray)(schema.games.gameId, userGameIds),
            orderBy: [(0, drizzle_orm_1.desc)(schema.games.updatedAt)],
        });
        const multiplayerGames = userGames.filter(g => !g.isSingleplayer);
        const singleplayerGames = userGames.filter(g => g.isSingleplayer);
        const activeGamesCount = multiplayerGames.filter(g => g.status === 'active' || g.status === 'waiting').length;
        const completedGames = multiplayerGames.filter(g => g.status === 'completed');
        const completedGameIds = completedGames.map(g => g.gameId);
        let gamesWon = 0;
        const historyData = [];
        // Singleplayer stats
        const singleplayerCompleted = singleplayerGames.filter(g => g.status === 'completed');
        // For singleplayer, if status is completed, the player won (usually). 
        // Need to verify if 'completed' means win in singleplayer context. 
        // BattleArena sets status='completed' when ANY robot gets coins.
        // In singleplayer, if player gets coins -> win. If bot gets coins -> loss?
        // We need to check who won in singleplayer too.
        let singleplayerWon = 0;
        let singleplayerLost = 0; // or total played
        // Helper to calculate wins
        const calculateWins = async (gamesToCheck, isSingleplayer) => {
            const gameIds = gamesToCheck.map(g => g.gameId);
            if (gameIds.length === 0)
                return 0;
            const allPlayers = await db.select({
                gameId: schema.gamePlayers.gameId,
                userId: schema.gamePlayers.userId,
                robotState: schema.gamePlayers.robotState,
                username: schema.users.username,
                team: schema.gamePlayers.team
            })
                .from(schema.gamePlayers)
                .leftJoin(schema.users, (0, drizzle_orm_1.eq)(schema.gamePlayers.userId, schema.users.userId))
                .where((0, drizzle_orm_1.inArray)(schema.gamePlayers.gameId, gameIds));
            let wins = 0;
            for (const game of gamesToCheck) {
                const players = allPlayers
                    .filter(p => p.gameId === game.gameId)
                    .map(p => {
                    const state = JSON.parse(p.robotState);
                    return {
                        username: p.username || "Bot",
                        userId: p.userId,
                        coins: state.coins || 0,
                        team: p.team
                    };
                })
                    .sort((a, b) => b.coins - a.coins);
                // Determine rank
                const rankedPlayers = players.map((p, index) => ({
                    ...p,
                    rank: index + 1
                }));
                // In singleplayer, user is PLAYER_1 (usually userId matches).
                // In multiplayer, userId matches.
                const userRank = rankedPlayers.find(p => p.userId === targetUserId)?.rank;
                if (userRank === 1) {
                    wins++;
                }
                // For multiplayer history, we push to list
                if (!isSingleplayer) {
                    historyData.push({
                        gameId: game.gameId,
                        publicId: game.publicId || null,
                        name: game.name,
                        dateFinished: game.updatedAt,
                        players: rankedPlayers
                    });
                }
            }
            return wins;
        };
        gamesWon = await calculateWins(completedGames, false);
        singleplayerWon = await calculateWins(singleplayerCompleted, true);
        // Extended stats from existing tables (no event-history table):
        // coins/turns from robot_state + games.current_turn; special uses
        // from game_moves planned commands; hits best-effort from
        // turn_results execution-log effect snapshots.
        const SPECIAL_IDS = ["SHOOT", "SHIELD", "MINE", "LASER", "BLAST"];
        const specialUses = Object.fromEntries(SPECIAL_IDS.map((k) => [k, 0]));
        const specialHits = Object.fromEntries(SPECIAL_IDS.map((k) => [k, 0]));
        let totalCoins = 0, totalTurns = 0, commandsQueued = 0, turnsPlayed = 0;
        for (const part of userParticipations) {
            try {
                totalCoins += JSON.parse(part.robotState).coins || 0;
            }
            catch { }
        }
        for (const g of userGames)
            totalTurns += Math.max(0, (g.currentTurn || 1) - 1);
        const myPlayerIds = userParticipations.map((p) => p.id);
        if (myPlayerIds.length) {
            const myMoves = await db.query.gameMoves.findMany({ where: (0, drizzle_orm_1.inArray)(schema.gameMoves.playerId, myPlayerIds) });
            turnsPlayed = myMoves.length;
            for (const row of myMoves) {
                try {
                    const moves = JSON.parse(row.moves);
                    for (const m of Array.isArray(moves) ? moves : []) {
                        const type = String(typeof m === "string" ? m : m?.type ?? "").toUpperCase();
                        if (type)
                            commandsQueued++;
                        if (specialUses[type] !== undefined)
                            specialUses[type]++;
                    }
                }
                catch { }
            }
            const results = await db.query.turnResults.findMany({ where: (0, drizzle_orm_1.inArray)(schema.turnResults.gameId, userGameIds) });
            const myIds = new Set([...myPlayerIds.map(String), targetUserId, targetUserProfile.username]);
            for (const r of results) {
                try {
                    const log = JSON.parse(r.executionLog);
                    for (const snap of Array.isArray(log) ? log : []) {
                        const kind = String(snap?.effect?.kind ?? snap?.effect?.type ?? snap?.kind ?? "").toUpperCase();
                        if (specialHits[kind] === undefined)
                            continue;
                        const actor = String(snap?.effect?.actorId ?? snap?.actorId ?? snap?.robotId ?? snap?.effect?.robotId ?? snap?.actorName ?? "");
                        const reason = String(snap?.reason ?? snap?.effect?.reason ?? "").toLowerCase();
                        const isHit = snap?.effect?.hit === true || /hit|lose|lost|drain|blocked/.test(reason);
                        if (isHit && (myIds.has(actor) || reason.includes(String(targetUserProfile.username).toLowerCase())))
                            specialHits[kind]++;
                    }
                }
                catch { }
            }
        }
        const completedCount = completedGames.length + singleplayerCompleted.length;
        return {
            statusCode: 200,
            body: JSON.stringify({
                joinedAt: targetUserProfile.createdAt,
                username: targetUserProfile.username,
                ...imageUrls,
                robotShape,
                ...patternStyle,
                profileImageColumnsAvailable: imageCols.available,
                nextUsernameChangeAt: targetUserId === userId && targetUserProfile.usernameChangedAt
                    ? new Date(new Date(targetUserProfile.usernameChangedAt).getTime() + 10 * 24 * 3600000).toISOString()
                    : null,
                stats: {
                    totalGames: multiplayerGames.length, // Only multiplayer count in main stats?
                    gamesWon,
                    activeGamesCount,
                    // New stats
                    singleplayer: {
                        total: singleplayerGames.length,
                        won: singleplayerWon
                    },
                    totalCoins,
                    coinsPerGame: completedCount ? +(totalCoins / completedCount).toFixed(2) : 0,
                    coinsPerTurn: totalTurns ? +(totalCoins / totalTurns).toFixed(2) : 0,
                    totalTurns,
                    turnsPlayed,
                    commandsQueued,
                    specials: SPECIAL_IDS.map((id) => ({ id, uses: specialUses[id], hits: specialHits[id] }))
                },
                gameHistory: historyData,
            }),
            headers: { "Content-Type": "application/json", ...rl.headers },
        };
    }
    catch (error) {
        console.error("Get profile stats error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error fetching profile stats.",
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
