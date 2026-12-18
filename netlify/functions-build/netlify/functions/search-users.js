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
const entitlement_1 = require("./utils/entitlement");
const rateLimit_1 = require("./utils/rateLimit");
const handler = async (event) => {
    if (event.httpMethod !== "GET") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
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
        (0, apiTokens_1.assertTokenScope)(decoded, "search-users", event.httpMethod || "GET");
        userId = decoded.userId;
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const rl = (0, rateLimit_1.apiRateLimit)(event, "search-users", 30, userId);
    if (rl.response)
        return rl.response;
    try {
        const db = (0, db_1.getDbClient)();
        const locked = await (0, entitlement_1.lockedResponseIfLocked)(db, userId);
        if (locked)
            return locked;
        const query = event.queryStringParameters?.q;
        if (!query || query.length < 2) {
            return {
                statusCode: 200,
                body: JSON.stringify({ users: [] }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // Search for users with username matching the query
        // distinct limit to avoid leaking too much info or performance hits
        const foundUsers = await db.query.users.findMany({
            where: (0, drizzle_orm_1.ilike)(schema.users.username, `%${query}%`),
            columns: {
                userId: true,
                username: true,
            },
            limit: 10,
        });
        return {
            statusCode: 200,
            body: JSON.stringify({ users: foundUsers }),
            headers: { "Content-Type": "application/json", ...rl.headers },
        };
    }
    catch (error) {
        console.error("Search users error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error searching users.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
