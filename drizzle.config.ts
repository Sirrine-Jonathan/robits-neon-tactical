import { defineConfig } from "drizzle-kit";
import * as dotenv from "dotenv";

// Load environment variables from .env file or specific path
dotenv.config({ path: process.env.DOTENV_CONFIG_PATH || ".env" });

export default defineConfig({
  schema: "./db/schema.ts", // Path to your Drizzle schema file
  out: "./drizzle", // Directory for Drizzle Kit to output migrations (not strictly needed for push, but good practice)
  dialect: "postgresql", // Specify your database dialect
  dbCredentials: {
    url: process.env.NETLIFY_DATABASE_URL!, // Use your database connection string from environment variables
  },
});
