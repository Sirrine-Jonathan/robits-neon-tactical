import type { Handler } from "@netlify/functions";
import { sql } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { requireAuth, json } from "./utils/requireAuth";
import { normalizePushPreferences } from "../../src/pushPreferences";
import { resolveGameEnvironment } from "./utils/gameEnvironment";
import { ensurePushSubscriptionEnvironment } from "./utils/push";

/**
 * GET    -> { vapidPublicKey, enabled, preferences, configured }
 * POST   { subscription: {endpoint, keys:{p256dh, auth}}, enabled?, preferences? }
 * PUT    { enabled?, preferences? }
 * DELETE { endpoint }
 *
 * Tables ship in drizzle/0005_push-notifications.sql. Until that
 * migration runs this returns 503 { configured: false } and the
 * client shows push as not set up yet; nothing else breaks.
 */
const isMissingTable = (e: any) =>
  e?.code === "42P01" || /push_(subscriptions|preferences)/.test(String(e?.message || ""));

async function readPrefs(db: any, userId: string) {
  const rows: any = await db.execute(
    sql`SELECT enabled, prefs FROM push_preferences WHERE user_id = ${userId} LIMIT 1`
  );
  const row = rows?.rows?.[0] ?? rows?.[0];
  return {
    enabled: row ? row.enabled === true : true,
    preferences: normalizePushPreferences(row?.prefs),
  };
}

async function writePrefs(db: any, userId: string, enabled: boolean, preferences: unknown) {
  await db.execute(sql`
    INSERT INTO push_preferences (user_id, enabled, prefs, updated_at)
    VALUES (${userId}, ${enabled}, ${JSON.stringify(normalizePushPreferences(preferences))}::jsonb, now())
    ON CONFLICT (user_id) DO UPDATE
      SET enabled = EXCLUDED.enabled, prefs = EXCLUDED.prefs, updated_at = now()`);
}

export const handler: Handler = async (event) => {
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Unauthorized." });
  const db = getDbClient();
  const vapidPublicKey = process.env.VAPID_PUBLIC_KEY || null;
  try {
    if (event.httpMethod === "GET") {
      const prefs = await readPrefs(db, userId);
      return json(200, { vapidPublicKey, configured: !!vapidPublicKey, ...prefs });
    }
    const body = JSON.parse(event.body || "{}");
    if (event.httpMethod === "POST") {
      const sub = body.subscription;
      if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
        return json(400, { message: "A push subscription with endpoint and keys is required." });
      }
      // Stamp the environment this device subscribed from
      // (server-derived from Host/APP_URL) so game pushes only
      // reach installs of the same environment.
      await ensurePushSubscriptionEnvironment(db);
      await db.execute(sql`
        INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, environment, updated_at)
        VALUES (${userId}, ${sub.endpoint}, ${sub.keys.p256dh}, ${sub.keys.auth},
                ${resolveGameEnvironment(event)}, now())
        ON CONFLICT (endpoint) DO UPDATE
          SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh,
              auth = EXCLUDED.auth, environment = EXCLUDED.environment,
              updated_at = now()`);
      const current = await readPrefs(db, userId);
      const enabled = typeof body.enabled === "boolean" ? body.enabled : current.enabled;
      const preferences = body.preferences ?? current.preferences;
      await writePrefs(db, userId, enabled, preferences);
      return json(200, { vapidPublicKey, configured: !!vapidPublicKey, enabled, preferences: normalizePushPreferences(preferences) });
    }
    if (event.httpMethod === "PUT") {
      const current = await readPrefs(db, userId);
      const enabled = typeof body.enabled === "boolean" ? body.enabled : current.enabled;
      const preferences = body.preferences ?? current.preferences;
      await writePrefs(db, userId, enabled, preferences);
      return json(200, { vapidPublicKey, configured: !!vapidPublicKey, enabled, preferences: normalizePushPreferences(preferences) });
    }
    if (event.httpMethod === "DELETE") {
      if (body.endpoint) {
        await db.execute(sql`
          DELETE FROM push_subscriptions
          WHERE user_id = ${userId} AND endpoint = ${body.endpoint}`);
      }
      return json(200, { removed: true });
    }
    return json(405, { message: "Method Not Allowed" });
  } catch (e: any) {
    if (isMissingTable(e)) {
      return json(503, {
        configured: false,
        vapidPublicKey,
        message: "Push notifications are not set up on the server yet.",
      });
    }
    console.error("push-subscriptions error:", e);
    return json(500, { message: "Server error." });
  }
};
