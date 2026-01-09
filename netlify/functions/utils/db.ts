import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "../../../db/schema";

export const getDatabaseUrl = () => {
    let dbUrl = process.env.NETLIFY_DATABASE_URL;

    if (!dbUrl) {
        throw new Error("NETLIFY_DATABASE_URL is not defined");
    }

    // Fix password mismatch if PGPASSWORD is set (common in Neon integrations)
    if (process.env.PGPASSWORD) {
        try {
            const url = new URL(dbUrl);
            if (url.password !== process.env.PGPASSWORD) {
                console.log("Updating DB URL password from PGPASSWORD env var");
                url.password = process.env.PGPASSWORD;
                dbUrl = url.toString();
            }
        } catch (e) {
            console.error("Failed to parse/update database URL:", e);
        }
    }

    return dbUrl;
};

export const getDbClient = () => {
    const url = getDatabaseUrl();
    const sql = neon(url);
    return drizzle(sql, { schema });
};
