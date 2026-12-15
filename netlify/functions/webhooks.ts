import type { Handler } from "@netlify/functions";
import { randomBytes } from "crypto";
import { sql } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { requireAuth, json } from "./utils/requireAuth";
import { WEBHOOK_EVENTS, validateWebhookUrl, sendTestPing } from "./utils/webhookDispatch";
import { checkRateLimit, rateLimited } from "./utils/rateLimit";

/**
 * Per-user webhook settings.
 * GET: current config (secret masked) or { webhook: null }
 * POST { url, events, enabled }: create/update; secret generated server-side,
 *   returned in full only on first creation or { rotateSecret: true }.
 * POST { test: true }: send signed test ping.
 * DELETE: remove webhook.
 */
export const handler: Handler = async (event) => {
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Unauthorized." });
  const rl = checkRateLimit(`webhooks:${userId}`, event.httpMethod === "GET" ? 60 : 20);
  if (!rl.ok) return rateLimited(event.httpMethod === "GET" ? 60 : 20, rl.retryAfterSec);
  const db = getDbClient();
  try {
    if (event.httpMethod === "GET") {
      const rows: any = await db.execute(sql`SELECT url, events, enabled FROM user_webhooks WHERE user_id = ${userId} LIMIT 1`);
      const row = (rows.rows ?? rows)[0];
      if (!row) return json(200, { webhook: null });
      return json(200, { webhook: { url: row.url, events: row.events, enabled: row.enabled, secret: "whsec_••••••••" } });
    }
    if (event.httpMethod === "DELETE") {
      await db.execute(sql`DELETE FROM user_webhooks WHERE user_id = ${userId}`);
      return json(200, { removed: true });
    }
    if (event.httpMethod !== "POST") return json(405, { message: "Method Not Allowed" });
    const body = JSON.parse(event.body || "{}");
    if (body.test) {
      const ok = await sendTestPing(db, userId);
      return json(ok ? 200 : 502, { delivered: ok, message: ok ? "Test ping delivered." : "Receiver did not accept the test ping." });
    }
    const url = validateWebhookUrl(String(body.url || ""));
    if (!url) return json(400, { message: "Webhook URL must be a public https URL." });
    const events = (Array.isArray(body.events) ? body.events : []).filter((e: string) => (WEBHOOK_EVENTS as readonly string[]).includes(e) && e !== "test");
    const enabled = body.enabled !== false;
    const existing: any = await db.execute(sql`SELECT secret FROM user_webhooks WHERE user_id = ${userId} LIMIT 1`);
    const prev = (existing.rows ?? existing)[0];
    const fresh = !prev || body.rotateSecret === true;
    const secret = fresh ? "whsec_" + randomBytes(24).toString("hex") : prev.secret;
    await db.execute(sql`
      INSERT INTO user_webhooks (user_id, url, secret, events, enabled)
      VALUES (${userId}, ${url}, ${secret}, ${JSON.stringify(events)}::jsonb, ${enabled})
      ON CONFLICT (user_id) DO UPDATE SET url = EXCLUDED.url, secret = EXCLUDED.secret,
        events = EXCLUDED.events, enabled = EXCLUDED.enabled, updated_at = now()`);
    return json(200, { webhook: { url, events, enabled, ...(fresh ? { secret } : { secret: "whsec_••••••••" }) } });
  } catch (e: any) {
    if (e?.code === "42P01" || /user_webhooks/.test(String(e?.message))) {
      return json(503, { message: "Webhooks are not set up on this deployment yet." });
    }
    console.error("webhooks error", e);
    return json(500, { message: "Internal Server Error" });
  }
};
