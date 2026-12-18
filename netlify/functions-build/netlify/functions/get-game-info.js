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
const publicId_1 = require("./utils/publicId");
const specials_1 = require("../../src/game/specials");
const handler = async (event) => {
    if (event.httpMethod !== "GET") {
        return { statusCode: 405, body: "Method Not Allowed" };
    }
    // Auth optional? No, typically authenticated users view it.
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return { statusCode: 401, body: "Unauthorized" };
    }
    const token = authHeader.split(" ")[1];
    try {
        await (0, auth_1.verifyNeonToken)(token);
    }
    catch (error) {
        return { statusCode: 401, body: "Invalid token" };
    }
    const pathParts = event.path.split('/');
    const gameIdParam = pathParts[pathParts.length - 1];
    if (!gameIdParam) {
        return { statusCode: 400, body: "Invalid Game ID" };
    }
    try {
        const db = (0, db_1.getDbClient)();
        const game = await (0, publicId_1.resolveGame)(db, gameIdParam);
        if (!game) {
            return { statusCode: 404, body: JSON.stringify({ message: "Game not found" }) };
        }
        const gameId = game.gameId;
        let settings = {};
        try {
            settings = JSON.parse(game.settings || "{}");
        }
        catch {
            settings = {};
        }
        const players = await db.select({
            id: schema.gamePlayers.id,
            userId: schema.gamePlayers.userId,
            username: schema.users.username,
            team: schema.gamePlayers.team,
            robotState: schema.gamePlayers.robotState
        })
            .from(schema.gamePlayers)
            .leftJoin(schema.users, (0, drizzle_orm_1.eq)(schema.gamePlayers.userId, schema.users.userId))
            .where((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId));
        const playerList = players.map(p => {
            const state = JSON.parse(p.robotState || "{}"); // robotState is a string
            const fallbackName = p.team.startsWith("BOT") ? p.team : `Robot ${p.id}`;
            return {
                username: p.username || state.name || fallbackName,
                color: state.color || "gray"
            };
        });
        const invites = await db.select({
            username: schema.users.username,
            userId: schema.notifications.userId,
        })
            .from(schema.notifications)
            .leftJoin(schema.users, (0, drizzle_orm_1.eq)(schema.notifications.userId, schema.users.userId))
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.notifications.type, "invite"), (0, drizzle_orm_1.like)(schema.notifications.payload, `%"gameId":${gameId}%`)));
        const joinedUserIds = new Set(players.map((p) => p.userId).filter(Boolean));
        const outstandingInvites = invites
            .filter((i) => i.username && !joinedUserIds.has(i.userId))
            .map((i) => i.username);
        return {
            statusCode: 200,
            body: JSON.stringify({
                gameId: game.gameId,
                publicId: await (0, publicId_1.ensurePublicId)(db, game),
                name: game.name,
                status: game.status,
                players: playerList,
                outstandingInvites,
                isSingleplayer: game.isSingleplayer,
                specialMoves: (0, specials_1.normalizeSpecialMoves)(settings.specialMoves),
                enabledHazards: settings.enabledHazards ?? null,
                gridSize: settings.gridSize ?? null,
                coinsToWin: settings.coinsToWin ?? null,
                maxPlayers: settings.maxPlayers ?? null,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        return { statusCode: 500, body: error.message };
    }
};
exports.handler = handler;
