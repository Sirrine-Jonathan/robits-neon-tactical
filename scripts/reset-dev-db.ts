import { neon } from "@neondatabase/serverless";
import * as dotenv from "dotenv";

// Load environment variables strictly from the provided path
const envPath = process.env.DOTENV_CONFIG_PATH;
if (!envPath) {
  console.error("❌ ERROR: DOTENV_CONFIG_PATH must be explicitly provided.");
  console.error("   Example: cross-env DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/reset-dev-db.ts");
  process.exit(1);
}

dotenv.config({ path: envPath });

const dbUrl = process.env.NETLIFY_DATABASE_URL;

if (!dbUrl) {
  console.error("❌ ERROR: NETLIFY_DATABASE_URL is not defined in the loaded env file.");
  process.exit(1);
}

// CRITICAL SAFETY CHECK 1: Disallow production host keywords via environment variable
const prodIdentifier = process.env.PRODUCTION_DB_IDENTIFIER;
if (prodIdentifier && dbUrl.includes(prodIdentifier)) {
  console.error("🛑 CRITICAL SAFETY BREACH: Attempted to reset PRODUCTION database.");
  console.error("   The URL contains production identifiers. Operation aborted.");
  process.exit(1);
}

// CRITICAL SAFETY CHECK 2: Require explicit confirmation variable
if (process.env.CONFIRM_RESET_DELETE_ALL_DATA !== "true") {
  console.error("🛑 SAFETY CHECK: CONFIRM_RESET_DELETE_ALL_DATA=true is missing.");
  console.error("   To proceed, you must set this environment variable.");
  process.exit(1);
}

const sql = neon(dbUrl);

async function resetDb() {
  console.log(`⚠️  DANGER: RESETTING DATABASE at: ...${dbUrl.slice(-30)}`);
  console.log("    THIS WILL PERMANENTLY DELETE ALL DATA.");
  
  try {
    // Drop and recreate public schema to wipe everything
    await sql`DROP SCHEMA public CASCADE`;
    await sql`CREATE SCHEMA public`;
    
    console.log("✅ Database reset successful. Environment is clean.");
  } catch (error: any) {
    console.error("❌ Failed to reset database:", error.message);
    process.exit(1);
  }
}

resetDb();