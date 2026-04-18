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
const drizzle_orm_1 = require("drizzle-orm");
const schema = __importStar(require("../../db/schema"));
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
            body: JSON.stringify({ message: "Unauthorized" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const token = authHeader.split(" ")[1];
        const decoded = await (0, auth_1.verifyNeonToken)(token);
        const adminUserId = decoded.userId;
        const db = (0, db_1.getDbClient)();
        // Verify admin status
        const admin = await db.select().from(schema.users).where((0, drizzle_orm_1.eq)(schema.users.userId, adminUserId)).limit(1);
        if (!admin || admin.length === 0 || admin[0].username !== "Enirrisky") {
            return {
                statusCode: 403,
                body: JSON.stringify({ message: "Forbidden: Admin access only" }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const { targetUserId } = JSON.parse(event.body || "{}");
        if (!targetUserId) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Bad Request: targetUserId is required" }),
                headers: { "Content-Type": "application/json" },
            };
        }
        if (targetUserId === adminUserId) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Bad Request: Cannot delete yourself" }),
                headers: { "Content-Type": "application/json" },
            };
        }
        console.log(`Admin ${adminUserId} is deleting user ${targetUserId}`);
        // Cleanup dependencies
        await db.delete(schema.notifications).where((0, drizzle_orm_1.eq)(schema.notifications.userId, targetUserId));
        await db.delete(schema.games).where((0, drizzle_orm_1.eq)(schema.games.ownerId, targetUserId));
        await db.delete(schema.gamePlayers).where((0, drizzle_orm_1.eq)(schema.gamePlayers.userId, targetUserId));
        await db.delete(schema.defectReports).where((0, drizzle_orm_1.eq)(schema.defectReports.userId, targetUserId));
        await db.delete(schema.feedback).where((0, drizzle_orm_1.eq)(schema.feedback.userId, targetUserId));
        // Finally delete user
        await db.delete(schema.users).where((0, drizzle_orm_1.eq)(schema.users.userId, targetUserId));
        return {
            statusCode: 200,
            body: JSON.stringify({ message: "User deleted successfully" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Admin delete user error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({ message: "Internal Server Error." }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
