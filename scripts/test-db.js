import 'dotenv/config';
import { neon } from "@neondatabase/serverless";

const run = async () => {
    try {
        console.log("Testing DB connection...");
        if (!process.env.NETLIFY_DATABASE_URL) {
            throw new Error("NETLIFY_DATABASE_URL is missing");
        }
        
        const sql = neon(process.env.NETLIFY_DATABASE_URL);

        console.log("Connection object created. Executing query...");
        
        // Simple query to check connection
        const result = await sql`SELECT 1 as res`;
        console.log("Query result:", result);
        
        console.log("DB Connection SUCCESS");
    } catch (e) {
        console.error("DB Connection FAILED:", e);
    }
};

run();