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
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = (0, serverless_1.neon)(process.env.NETLIFY_DATABASE_URL);
const db = (0, neon_http_1.drizzle)(sql, { schema });
const JWT_SECRET = process.env.JWT_SECRET;
const handler = async (event) => {
    if (event.httpMethod !== "GET") {
        return { statusCode: 405, body: "Method Not Allowed" };
    }
    // Auth optional? No, typically authenticated users view it.
    const authHeader = event.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return { statusCode: 401, body: "Unauthorized" };
    }
    const token = authHeader.split(" ")[1];
    try {
        if (!JWT_SECRET)
            throw new Error("JWT Secret missing");
        jsonwebtoken_1.default.verify(token, JWT_SECRET);
    }
    catch (error) {
        return { statusCode: 401, body: "Invalid token" };
    }
    const pathParts = event.path.split('/');
    const gameIdParam = pathParts[pathParts.length - 1];
    const gameId = parseInt(gameIdParam);
    if (isNaN(gameId)) {
        return { statusCode: 400, body: "Invalid Game ID" };
    }
    try {
        const game = (await db.select().from(schema.games).where((0, drizzle_orm_1.eq)(schema.games.gameId, gameId)).limit(1))[0];
        if (!game) {
            return { statusCode: 404, body: JSON.stringify({ message: "Game not found" }) };
        }
        const players = await db.select({
            username: schema.users.username,
            team: schema.gamePlayers.team,
            color: schema.gamePlayers.robotState
        })
            .from(schema.gamePlayers)
            .leftJoin(schema.users, (0, drizzle_orm_1.eq)(schema.gamePlayers.userId, schema.users.userId))
            .where((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId));
        const playerList = players.map(p => {
            const state = JSON.parse(p.color || "{}"); // robotState is a string
            return {
                username: p.username || (p.team.startsWith("BOT") ? p.team : "Unknown"),
                color: state.color || "gray"
            };
        });
        return {
            statusCode: 200,
            body: JSON.stringify({
                gameId: game.gameId,
                name: game.name,
                status: game.status,
                players: playerList,
                isSingleplayer: game.isSingleplayer
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        return { statusCode: 500, body: error.message };
    }
};
exports.handler = handler;
