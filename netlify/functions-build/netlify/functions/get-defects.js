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
        const userId = decoded.userId; // verifyNeonToken returns VerifiedUser where userId is string
        const db = (0, db_1.getDbClient)();
        // Check if user is admin (Enirrisky) with retry
        let user;
        let retries = 3;
        while (retries > 0) {
            try {
                user = await db.select().from(schema.users).where((0, drizzle_orm_1.eq)(schema.users.userId, userId)).limit(1);
                break;
            }
            catch (e) {
                console.error(`Attempt ${4 - retries} failed:`, e.message);
                if (retries === 1)
                    throw e;
                if (e.message.includes('ConnectTimeoutError') || e.message.includes('fetch failed') || e.code === 'ECONNRESET') {
                    console.log(`DB connection failed, retrying...`);
                    retries--;
                    await new Promise(resolve => setTimeout(resolve, 1000));
                }
                else {
                    throw e;
                }
            }
        }
        if (!user || user.length === 0 || user[0].username !== "Enirrisky") {
            return {
                statusCode: 403,
                body: JSON.stringify({ message: "Forbidden: Admin access only" }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Fetch defects with the reporter's username for the admin list.
        const defects = await db.select({
            id: schema.defectReports.id,
            userId: schema.defectReports.userId,
            username: schema.users.username,
            description: schema.defectReports.description,
            stepsToReproduce: schema.defectReports.stepsToReproduce,
            gameId: schema.defectReports.gameId,
            createdAt: schema.defectReports.createdAt,
            status: schema.defectReports.status,
        })
            .from(schema.defectReports)
            .leftJoin(schema.users, (0, drizzle_orm_1.eq)(schema.defectReports.userId, schema.users.userId))
            .orderBy((0, drizzle_orm_1.desc)(schema.defectReports.createdAt));
        return {
            statusCode: 200,
            body: JSON.stringify(defects),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Get defects error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({ message: "Internal Server Error." }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
