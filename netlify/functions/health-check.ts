import { Handler } from "@netlify/functions";
import { getDbClient } from "./utils/db";
import { sql } from "drizzle-orm";

/**
 * Public uptime probe (see docs/OPS_RUNBOOK.md). Deliberately minimal:
 * no error messages, env details, or version info in the response.
 * Full error detail goes to the function log only.
 */
export const handler: Handler = async () => {
    try {
        const db = getDbClient();
        await db.execute(sql`SELECT 1 as health_check`);
        return {
            statusCode: 200,
            headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
            body: JSON.stringify({
                status: "ok",
                database: "connected",
                timestamp: new Date().toISOString(),
            }),
        };
    } catch (error) {
        console.error("Health check failed:", error);
        return {
            statusCode: 500,
            headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
            body: JSON.stringify({
                status: "error",
                timestamp: new Date().toISOString(),
            }),
        };
    }
};
