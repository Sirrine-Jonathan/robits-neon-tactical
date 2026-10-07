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
        };
    }
    // 1. Verify Token
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return { statusCode: 401, body: JSON.stringify({ message: "Missing token" }) };
    }
    const token = authHeader.split(" ")[1];
    let userClaims;
    try {
        userClaims = await (0, auth_1.verifyNeonToken)(token);
    }
    catch (e) {
        return { statusCode: 401, body: JSON.stringify({ message: "Invalid token" }) };
    }
    const { sub: userId } = userClaims;
    try {
        const db = (0, db_1.getDbClient)();
        // 2. Fetch user to verify they are a test user
        const userToDelete = await db.select().from(schema.users).where((0, drizzle_orm_1.eq)(schema.users.userId, userId)).limit(1);
        if (userToDelete.length === 0) {
            return { statusCode: 404, body: JSON.stringify({ message: "User not found" }) };
        }
        const user = userToDelete[0];
        const isTestUser = user.username.startsWith("auth_user_") ||
            user.username.startsWith("host") ||
            user.username.startsWith("guest") ||
            user.username.startsWith("bug_reporter_") ||
            user.username.startsWith("rob_");
        if (!isTestUser) {
            return {
                statusCode: 403,
                body: JSON.stringify({ message: "Operation not allowed. Not a test user." })
            };
        }
        console.log(`Deleting test user: ${user.username} (${userId})`);
        // 3. Cleanup dependencies
        // Delete notifications (handled by cascade in schema, but being safe)
        await db.delete(schema.notifications).where((0, drizzle_orm_1.eq)(schema.notifications.userId, userId));
        // Delete games owned by user (will cascade delete game_players, game_moves, etc. if set up, checking schema...)
        // Schema: 
        // games: ownerId -> users.userId (NO CASCADE defined in schema.ts read earlier)
        // game_players: gameId -> games.gameId (CASCADE defined)
        // game_moves: playerId -> gamePlayers.id (CASCADE defined)
        // turn_results: gameId -> games.gameId (CASCADE defined)
        // So if we delete games, the rest should go.
        // But we also need to handle game_players entries for games this user joined but DOES NOT own.
        // Step 3a: Delete games owned by this user
        await db.delete(schema.games).where((0, drizzle_orm_1.eq)(schema.games.ownerId, userId));
        // Step 3b: Delete game_players records for this user (for games they joined but don't own)
        // Note: Deleting a player might leave a game in a weird state, but for test cleanup it's fine.
        await db.delete(schema.gamePlayers).where((0, drizzle_orm_1.eq)(schema.gamePlayers.userId, userId));
        // 4. Delete user
        await db.delete(schema.users).where((0, drizzle_orm_1.eq)(schema.users.userId, userId));
        return {
            statusCode: 200,
            body: JSON.stringify({ message: "Test user deleted successfully" }),
        };
    }
    catch (error) {
        console.error("Delete user error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({ message: "Server error", error: error.message }),
        };
    }
};
exports.handler = handler;
