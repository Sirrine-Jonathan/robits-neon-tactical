import { neon } from "@neondatabase/serverless";

const dbUrl = process.env.NETLIFY_DATABASE_URL;

if (!dbUrl) {
  console.error("❌ NETLIFY_DATABASE_URL is not defined.");
  process.exit(1);
}

console.log(`Connecting to: ${dbUrl.replace(/:[^:]*@/, ":****@")} ...`);

const sql = neon(dbUrl);

async function testConnection() {
  try {
    const result = await sql`SELECT count(*) FROM users`;
    console.log("✅ Connection SUCCESS!");
    console.log(`   Found ${result[0].count} users.`);
  } catch (error: any) {
    console.error("❌ Connection FAILED:", error.message);
    if (error.code) console.error("   Code:", error.code);
  }
}

testConnection();
