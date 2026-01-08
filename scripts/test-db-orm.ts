import 'dotenv/config';
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../db/schema"; 
import { eq } from "drizzle-orm";

const run = async () => {
    try {
        console.log("Testing DB ORM connection...");
        if (!process.env.NETLIFY_DATABASE_URL) {
            throw new Error("NETLIFY_DATABASE_URL is missing");
        }
        
        const sql = neon(process.env.NETLIFY_DATABASE_URL);
        const db = drizzle(sql, { schema });

        console.log("Connection object created. querying users...");
        
        // Simple query
        const users = await db.select().from(schema.users).limit(1);
        console.log("Users found:", users.length);
        
        console.log("DB ORM Connection SUCCESS");
    } catch (e) {
        console.error("DB ORM Connection FAILED:", e);
    }
};

run();
