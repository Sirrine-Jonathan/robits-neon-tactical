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
    if (event.httpMethod !== "GET") {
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
        const userId = decoded.userId;
        const db = (0, db_1.getDbClient)();
        // Verify admin status
        const user = await db.select().from(schema.users).where((0, drizzle_orm_1.eq)(schema.users.userId, userId)).limit(1);
        if (!user || user.length === 0 || user[0].username !== "Enirrisky") {
            return {
                statusCode: 403,
                body: JSON.stringify({ message: "Forbidden: Admin access only" }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Fetch all users
        const allUsers = await db.select().from(schema.users).orderBy((0, drizzle_orm_1.desc)(schema.users.createdAt));
        return {
            statusCode: 200,
            body: JSON.stringify({
                users: allUsers
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Get all users error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({ message: "Internal Server Error." }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
