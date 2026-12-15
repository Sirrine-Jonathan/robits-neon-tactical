import { createHmac } from "crypto";
import { sql } from "drizzle-orm";

export const WEBHOOK_EVENTS = ["turn_ready","invite","game_start","game_end","friend_added","deadline_reminder","test"] as const;
export type WebhookEvent = typeof WEBHOOK_EVENTS[number];

/** Map in-app notification types to webhook events. */
export function webhookEventForNotification(type: string): WebhookEvent | null {
  switch (type) {
    case "invite": case "rematch_invite": return "invite";
    case "game_start": return "game_start";
    case "turn_execution": return "turn_ready";
    case "move_reminder": return "deadline_reminder";
    case "game_end": return "game_end";
    case "friend_added": return "friend_added";
    default: return null;
  }
}

export function signWebhook(secret: string, timestamp: string, body: string): string {
  return "sha256=" + createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

/** SSRF guard: https only, no credentials, no localhost/private literal hosts. */
export function validateWebhookUrl(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return null;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)) return null;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return null;
  if (host === "::1" || host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd")) return null;
  return u.toString();
}

async function post(url: string, secret: string, event: string, payload: any): Promise<boolean> {
  const body = JSON.stringify({ event, sentAt: new Date().toISOString(), data: payload });
  const ts = String(Math.floor(Date.now() / 1000));
  try {
    const res = await fetch(url, {
      method: "POST", redirect: "manual",
      headers: { "Content-Type": "application/json", "X-Robits-Event": event,
        "X-Robits-Timestamp": ts, "X-Robits-Signature": signWebhook(secret, ts, body) },
      body, signal: AbortSignal.timeout(5000),
    });
    return res.status >= 200 && res.status < 300;
  } catch { return false; }
}

/** Fire-and-forget dispatch; never throws, no-op pre-migration. */
export async function dispatchWebhook(db: any, userId: string, event: WebhookEvent, payload: any): Promise<void> {
  try {
    const rows: any = await db.execute(sql`SELECT url, secret, events FROM user_webhooks WHERE user_id = ${userId} AND enabled = true LIMIT 1`);
    const row = (rows.rows ?? rows)[0];
    if (!row) return;
    const events: string[] = Array.isArray(row.events) ? row.events : JSON.parse(row.events || "[]");
    if (event !== "test" && !events.includes(event)) return;
    await post(row.url, row.secret, event, payload);
  } catch { /* pre-migration or receiver down: in-app notification is source of truth */ }
}

/** Dispatch for a batch of in-app notification rows just inserted. */
export async function dispatchForNotifications(db: any, rows: Array<{userId: string; type: string; title?: string; message?: string; payload?: string}>): Promise<void> {
  await Promise.all(rows.map(async (r) => {
    const event = webhookEventForNotification(r.type);
    if (!event) return;
    let data: any = {};
    try { data = r.payload ? JSON.parse(r.payload) : {}; } catch { /* ignore */ }
    await dispatchWebhook(db, r.userId, event, { ...data, title: r.title, message: r.message });
  }));
}

export async function sendTestPing(db: any, userId: string): Promise<boolean> {
  const rows: any = await db.execute(sql`SELECT url, secret FROM user_webhooks WHERE user_id = ${userId} LIMIT 1`);
  const row = (rows.rows ?? rows)[0];
  if (!row) return false;
  return post(row.url, row.secret, "test", { message: "Robits webhook test ping" });
}
