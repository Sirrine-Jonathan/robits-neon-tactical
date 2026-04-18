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
const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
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
                    message: `Cannot leave a game that is not in 'waiting' status.`,
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const player = (await db.select().from(schema.gamePlayers).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId), (0, drizzle_orm_1.eq)(schema.gamePlayers.userId, userId))).limit(1))[0];
        if (!player) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "You are not in this game." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        if (player.team === 'PLAYER_1') {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Host cannot leave the game. Please terminate the game instead." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        await db.delete(schema.gamePlayers).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId), (0, drizzle_orm_1.eq)(schema.gamePlayers.userId, userId)));
        console.log(`[LEAVE GAME] User ${userId} left Match ${gameId}.`);
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: `Successfully left game ${gameId}.`,
                gameId,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Leave game error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error leaving game.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
