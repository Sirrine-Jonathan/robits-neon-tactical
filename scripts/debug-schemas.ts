import { neon } from "@neondatabase/serverless";

const dbUrl = process.env.NETLIFY_DATABASE_URL;

if (!dbUrl) {
  console.error("❌ NETLIFY_DATABASE_URL is not defined.");
  process.exit(1);
}

const sql = neon(dbUrl);

async function listSchemas() {
  try {
    console.log("🔍 analyzing database schemas...");
    
    // List all schemas
    const schemas = await sql`
      SELECT schema_name 
      FROM information_schema.schemata 
      WHERE schema_name NOT IN ('information_schema', 'pg_catalog', 'pg_toast')
    `;

    console.log(`Found ${schemas.length} schemas:`, schemas.map(s => s.schema_name).join(", "));

    for (const s of schemas) {
      const schemaName = s.schema_name;
      
      // Check for users table in this schema
      const tables = await sql`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = ${schemaName} AND table_name = 'users'
      `;

      if (tables.length > 0) {
        // Count rows
        try {
            // Use sql() for raw string execution if the driver supports it, or specific raw helper
            // For Neon serverless:
            const result = await sql`SELECT count(*) FROM public.users`; // Hardcoded check for public first
            if (schemaName === 'public') {
                 console.log(`   📂 Schema 'public': Found 'users' table with ${result[0].count} rows.`);
            } else {
                 console.log(`   📂 Schema '${schemaName}': Found 'users' table (skipping count due to driver limits).`);
            }
        } catch (e: any) {
            console.log(`   📂 Schema '${schemaName}': Found 'users' table but failed to count: ${e.message}`);
        }
      } else {
        console.log(`   📂 Schema '${schemaName}': No 'users' table.`);
      }
    }

  } catch (error: any) {
    console.error("❌ Error listing schemas:", error.message);
  }
}

listSchemas();
