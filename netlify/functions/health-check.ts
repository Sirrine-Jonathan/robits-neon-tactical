import { Handler } from "@netlify/functions";
import { getDbClient } from "./utils/db";
import { sql } from "drizzle-orm";

export const handler: Handler = async (event, context) => {
    try {
        const db = getDbClient();
        
        // Simple query to verify DB connection
        const result = await db.execute(sql`SELECT 1 as health_check`);
        
        return {
            statusCode: 200,
            body: JSON.stringify({
                status: "ok",
                database: "connected",
                timestamp: new Date().toISOString(),
                environment: {
                    hasDatabaseUrl: !!process.env.NETLIFY_DATABASE_URL,
                    nodeVersion: process.version
                }
            }),
        };
    } catch (error) {
        console.error("Health check failed:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                status: "error",
                message: error instanceof Error ? error.message : "Unknown error",
                timestamp: new Date().toISOString()
            }),
        };
    }
};
