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
    // Only allow this in test environments or if explicitly enabled
    // For now, we rely on the fact that this is a "hidden" endpoint, 
    // but ideally we'd check process.env.NODE_ENV === 'test' or similar.
    // Since we are running E2E on the "live" dev server, we'll just require auth.
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const token = authHeader.split(" ")[1];
        const decoded = await (0, auth_1.verifyNeonToken)(token);
        const userId = decoded.userId;
        const db = (0, db_1.getDbClient)();
        // Delete all defect reports by this user (the E2E account).
        const own = await db.delete(schema.defectReports)
            .where((0, drizzle_orm_1.eq)(schema.defectReports.userId, userId))
            .returning({ id: schema.defectReports.id });
        // Sweep anonymous E2E leftovers too: older specs submitted the
        // exact test descriptions while logged out, so per-user cleanup
        // could never reach them (52 accumulated in admin). Only test
        // accounts (or the admin) may trigger the anonymous sweep, and
        // only exact test descriptions with no owner are removed.
        let anonymousDeleted = 0;
        const caller = (await db.select({ username: schema.users.username })
            .from(schema.users).where((0, drizzle_orm_1.eq)(schema.users.userId, userId)).limit(1))[0];
        const isTestAccount = /^(bug_reporter_|rob_|auth_user_|host_|guest_)/.test(caller?.username ?? "")
            || caller?.username === "Enirrisky";
        if (isTestAccount) {
            const swept = await db.delete(schema.defectReports)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.isNull)(schema.defectReports.userId), (0, drizzle_orm_1.inArray)(schema.defectReports.description, ["E2E Test", "E2E Test Bug Report Description"])))
                .returning({ id: schema.defectReports.id });
            anonymousDeleted = swept.length;
        }
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "Defect reports deleted successfully.",
                deleted: own.length,
                anonymousDeleted,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Delete defect error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({ message: "Internal Server Error." }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
