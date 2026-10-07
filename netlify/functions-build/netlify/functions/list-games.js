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
const constants_1 = require("../../constants");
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
        console.warn("Authentication failed: Missing or malformed Authorization header.", {
            hasHeader: !!authHeader,
            headerValue: authHeader ? "present" : "missing"
        });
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
        console.warn("Authentication failed: Invalid token.", {
            error: error.message,
            tokenPreview: token ? `${token.substring(0, 10)}...` : "none"
        });
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const db = (0, db_1.getDbClient)();
        // 1.5 Auto-terminate games older than 3 days
        const threeDaysAgo = new Date();
        threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
        await db.update(schema.games)
            .set({ status: 'cancelled' })
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.games.status, 'waiting'), (0, drizzle_orm_1.lt)(schema.games.createdAt, threeDaysAgo)));
        // 1.5.5 Mark active games as abandoned if lastTurnAt > 3 days
        await db.update(schema.games)
            .set({ status: 'abandoned', updatedAt: new Date() })
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.games.status, 'active'), (0, drizzle_orm_1.lt)(schema.games.lastTurnAt, threeDaysAgo)));
        // 1.6 Delete cancelled or abandoned games older than 1 day
        const oneDayAgo = new Date();
        oneDayAgo.setDate(oneDayAgo.getDate() - 1);
        const staleGames = await db.select({ gameId: schema.games.gameId })
            .from(schema.games)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.or)((0, drizzle_orm_1.eq)(schema.games.status, 'cancelled'), (0, drizzle_orm_1.eq)(schema.games.status, 'abandoned')), (0, drizzle_orm_1.lt)(schema.games.updatedAt, oneDayAgo)));
        if (staleGames.length > 0) {
            const staleGameIds = staleGames.map(g => g.gameId);
            // Delete dependent records first
            await db.delete(schema.gameMoves).where((0, drizzle_orm_1.inArray)(schema.gameMoves.gameId, staleGameIds));
            await db.delete(schema.gamePlayers).where((0, drizzle_orm_1.inArray)(schema.gamePlayers.gameId, staleGameIds));
            await db.delete(schema.games).where((0, drizzle_orm_1.inArray)(schema.games.gameId, staleGameIds));
        }
        // 2. Query for waiting games and player counts
        const gamesWithPlayers = await db
            .select({
            gameId: schema.games.gameId,
            name: schema.games.name,
            status: schema.games.status,
            currentTurn: schema.games.currentTurn,
            createdAt: schema.games.createdAt,
            lastTurnAt: schema.games.lastTurnAt,
            settings: schema.games.settings,
            playersCount: (0, drizzle_orm_1.count)(schema.gamePlayers.id),
            hostName: schema.users.username,
        })
            .from(schema.games)
            .leftJoin(schema.gamePlayers, (0, drizzle_orm_1.eq)(schema.games.gameId, schema.gamePlayers.gameId))
            .leftJoin(schema.users, (0, drizzle_orm_1.eq)(schema.games.ownerId, schema.users.userId))
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.or)((0, drizzle_orm_1.eq)(schema.games.status, 'waiting'), (0, drizzle_orm_1.eq)(schema.games.status, 'active')), (0, drizzle_orm_1.eq)(schema.games.isSingleplayer, false)))
            .groupBy(schema.games.gameId, schema.games.name, schema.games.status, schema.games.currentTurn, schema.games.createdAt, schema.games.lastTurnAt, schema.games.settings, schema.users.username);
        // 3. Get games where current user is a participant
        const userGames = await db
            .select({ gameId: schema.gamePlayers.gameId })
            .from(schema.gamePlayers)
            .where((0, drizzle_orm_1.eq)(schema.gamePlayers.userId, userId));
        const userGameIds = new Set(userGames.map(g => g.gameId));
        const availableGames = gamesWithPlayers.filter(game => {
            let maxPlayers = constants_1.MAX_PLAYERS;
            try {
                const settings = JSON.parse(game.settings || "{}");
                if (settings.maxPlayers)
                    maxPlayers = settings.maxPlayers;
            }
            catch (e) { }
            return game.status === 'waiting' &&
                game.playersCount < maxPlayers &&
                !userGameIds.has(game.gameId);
        });
        const myGames = gamesWithPlayers.filter(game => userGameIds.has(game.gameId));
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "Games fetched successfully.",
                availableGames,
                myGames
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("List games error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error listing games.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
