import type { Handler } from "@netlify/functions";
import { sql } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { requireAuth, json } from "./utils/requireAuth";

/**
 * GET  -> { emailUpdatesEnabled, stored: "server" | "device" }
 * POST { emailUpdatesEnabled: boolean } -> same shape
 *
 * The column ships in drizzle/0002_email-updates.sql. Until that
 * migration runs, Postgres raises 42703 (undefined_column); we then
 * report stored: "device" and the client keeps the choice in
 * localStorage, re-syncing once the column exists. The column is
 * deliberately not declared in db/schema.ts yet, so ordinary
 * select() calls keep working pre-migration.
 *
 * Default is off. A future update-email sender must only mail users
 * with emailUpdatesEnabled = true AND a verified address in Neon
 * Auth; verification state is not duplicated here.
 */

const isMissingColumn = (e: any) =>
  e?.code === "42703" || /email_updates_enabled/.test(String(e?.message || ""));

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "GET" && event.httpMethod !== "POST") {
    return json(405, { message: "Method Not Allowed" });
  }
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Unauthorized." });

  const db = getDbClient();
  try {
    if (event.httpMethod === "GET") {
      const rows: any = await db.execute(
        sql`SELECT email_updates_enabled FROM users WHERE user_id = ${userId} LIMIT 1`
      );
      const row = rows?.rows?.[0] ?? rows?.[0];
      if (!row) return json(404, { message: "User not found." });
      return json(200, {
        emailUpdatesEnabled: row.email_updates_enabled === true,
        stored: "server",
      });
    }

    let enabled: unknown;
    try {
      enabled = JSON.parse(event.body || "{}").emailUpdatesEnabled;
    } catch {
      return json(400, { message: "Invalid request body." });
    }
    if (typeof enabled !== "boolean") {
      return json(400, { message: "emailUpdatesEnabled must be true or false." });
    }
    await db.execute(
      sql`UPDATE users SET email_updates_enabled = ${enabled}, updated_at = now() WHERE user_id = ${userId}`
    );
    return json(200, { emailUpdatesEnabled: enabled, stored: "server" });
  } catch (e: any) {
    if (isMissingColumn(e)) {
      // Pre-migration: client persists on device and re-syncs later.
      let enabled = false;
      if (event.httpMethod === "POST") {
        try {
          enabled = JSON.parse(event.body || "{}").emailUpdatesEnabled === true;
        } catch { /* keep false */ }
      }
      return json(200, { emailUpdatesEnabled: enabled, stored: "device" });
    }
    console.error("email-settings error:", e);
    return json(500, { message: "Server error." });
  }
};
