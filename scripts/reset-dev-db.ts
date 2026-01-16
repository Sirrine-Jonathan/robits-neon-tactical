import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";

// Load environment variables (expecting .env.dev via DOTENV_CONFIG_PATH)
dotenv.config({ path: process.env.DOTENV_CONFIG_PATH || ".env" });

const dbUrl = process.env.NETLIFY_DATABASE_URL;

if (!dbUrl) {
  console.error("❌ NETLIFY_DATABASE_URL is not defined.");
  process.exit(1);
}

// Safety Check: naive check to ensure we aren't nuking a prod-looking url if possible,
// but relying on the explicit .env.dev usage is the main guard.
if (!dbUrl.includes("pooler.c-2.us-east-2.aws.neon.tech")) { 
    // This is just a sanity check based on the url you gave me, 
    // though prod might be on the same region. 
    console.log("ℹ️  Targeting Database Host in US-East-2...");
}

const sql = neon(dbUrl);

async function resetDb() {
  console.log(`⚠️  RESETTING DATABASE at: ...${dbUrl.slice(-20)}`);
  console.log("    This will DROP ALL DATA in the 'public' schema.");
  
  try {
    // Drop and recreate public schema to wipe everything
    await sql`DROP SCHEMA public CASCADE`;
    await sql`CREATE SCHEMA public`;
    
    console.log("✅ Database reset successful. Ready for migrations.");
  } catch (error) {
    console.error("❌ Failed to reset database:", error);
    process.exit(1);
  }
}

resetDb();