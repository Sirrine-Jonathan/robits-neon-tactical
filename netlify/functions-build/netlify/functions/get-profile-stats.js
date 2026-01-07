import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js";
import { eq, inArray, desc } from "drizzle-orm";
import jwt from "jsonwebtoken";
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql, { schema });
const JWT_SECRET = process.env.JWT_SECRET;
export const handler = async (event) => {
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
        if (!JWT_SECRET)
            throw new Error("JWT Secret missing");
        const decoded = jwt.verify(token, JWT_SECRET);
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
        // 2. Determine Target User
        const targetUsername = event.queryStringParameters?.username;
        let targetUserId = userId;
        let targetUserProfile;
        if (targetUsername) {
            targetUserProfile = await db.query.users.findFirst({
                where: eq(schema.users.username, targetUsername),
                columns: {
                    userId: true,
                    username: true,
                    createdAt: true,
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
                where: eq(schema.users.userId, userId),
                columns: {
                    userId: true,
                    username: true,
                    createdAt: true,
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
        // 3. Fetch all games user is/was in
        const userParticipations = await db.query.gamePlayers.findMany({
            where: eq(schema.gamePlayers.userId, targetUserId),
        });
        const userGameIds = userParticipations.map(p => p.gameId);
        if (userGameIds.length === 0) {
            return {
                statusCode: 200,
                body: JSON.stringify({
                    joinedAt: targetUserProfile.createdAt,
                    username: targetUserProfile.username,
                    stats: {
                        totalGames: 0,
                        gamesWon: 0,
                        activeGamesCount: 0,
                    },
                    gameHistory: [],
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 4. Fetch the games details
        const userGames = await db.query.games.findMany({
            where: inArray(schema.games.gameId, userGameIds),
            orderBy: [desc(schema.games.updatedAt)],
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
                .leftJoin(schema.users, eq(schema.gamePlayers.userId, schema.users.userId))
                .where(inArray(schema.gamePlayers.gameId, gameIds));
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
        return {
            statusCode: 200,
            body: JSON.stringify({
                joinedAt: targetUserProfile.createdAt,
                username: targetUserProfile.username,
                stats: {
                    totalGames: multiplayerGames.length, // Only multiplayer count in main stats?
                    gamesWon,
                    activeGamesCount,
                    // New stats
                    singleplayer: {
                        total: singleplayerGames.length,
                        won: singleplayerWon
                    }
                },
                gameHistory: historyData,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Get profile stats error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error fetching profile stats.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
