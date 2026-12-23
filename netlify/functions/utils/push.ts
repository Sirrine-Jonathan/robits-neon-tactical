import { createCipheriv, createECDH, createPrivateKey, createSign, hkdfSync, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { PushType, shouldSendPush } from "../../../src/pushPreferences";

/**
 * Web Push sender (RFC 8291 aes128gcm + RFC 8292 VAPID), implemented
 * on Node crypto so no extra dependency/lockfile change is needed.
 *
 * Env vars (Netlify): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
 * VAPID_SUBJECT. Generate with scripts/generate-vapid-keys.mjs.
 * Never commit the private key.
 *
 * Everything here is best-effort: missing env vars, missing tables
 * (pre-migration, drizzle/0005_push-notifications.sql), or a dead
 * subscription must never break the game flow that triggered it.
 * In-app notifications remain the source of truth.
 */

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  /**
   * Game environment this push belongs to. Subscriptions are
   * stamped with the environment the device subscribed from, and
   * a game push only goes to installs of that same environment:
   * the relative game url would not resolve in another deploy.
   * Omit for account-level pushes (friend adds), which go to
   * every install. Never sent to the device.
   */
  environment?: string;
}

let subscriptionColumnReady: Promise<void> | null = null;

/** Idempotent push_subscriptions.environment (migration 0011). */
export function ensurePushSubscriptionEnvironment(db: any): Promise<void> {
  if (!subscriptionColumnReady) {
    subscriptionColumnReady = (async () => {
      await db.execute(sql`
        ALTER TABLE push_subscriptions
        ADD COLUMN IF NOT EXISTS environment varchar(128)
        NOT NULL DEFAULT 'production'`);
    })().catch((error) => {
      subscriptionColumnReady = null;
      throw error;
    });
  }
  return subscriptionColumnReady;
}

const b64urlToBuf = (s: string) => Buffer.from(s, "base64url");
const bufToB64url = (b: Buffer) => b.toString("base64url");

function vapidJwt(endpoint: string): string | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  const pub = b64urlToBuf(publicKey);
  if (pub.length !== 65 || pub[0] !== 4) return null;
  const header = bufToB64url(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = bufToB64url(Buffer.from(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: process.env.VAPID_SUBJECT || "mailto:robits@robits.fun",
  })));
  const signingInput = `${header}.${payload}`;
  const key = createPrivateKey({
    key: {
      kty: "EC", crv: "P-256",
      x: bufToB64url(pub.subarray(1, 33)),
      y: bufToB64url(pub.subarray(33, 65)),
      d: privateKey,
    },
    format: "jwk",
  } as any);
  const signature = createSign("sha256").update(signingInput)
    .sign({ key, dsaEncoding: "ieee-p1363" });
  return `${signingInput}.${bufToB64url(signature)}`;
}

/** Encrypt payload for one subscription (aes128gcm content encoding). */
export function encryptPushPayload(
  payload: string,
  p256dh: string,
  auth: string
): Buffer {
  const uaPublic = b64urlToBuf(p256dh);
  const authSecret = b64urlToBuf(auth);
  const ecdh = createECDH("prime256v1");
  const asPublic = ecdh.generateKeys();
  const sharedSecret = ecdh.computeSecret(uaPublic);
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "utf8"), uaPublic, asPublic,
  ]);
  const ikm = Buffer.from(hkdfSync("sha256", sharedSecret, authSecret, keyInfo, 32));
  const salt = randomBytes(16);
  const cek = Buffer.from(hkdfSync(
    "sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16
  ));
  const nonce = Buffer.from(hkdfSync(
    "sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12
  ));
  const plaintext = Buffer.concat([Buffer.from(payload, "utf8"), Buffer.from([2])]);
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header[20] = asPublic.length;
  return Buffer.concat([header, asPublic, ciphertext]);
}

async function sendOne(db: any, sub: any, payload: PushPayload): Promise<void> {
  const jwt = vapidJwt(sub.endpoint);
  if (!jwt) return;
  const { environment: _environment, ...devicePayload } = payload;
  const body = encryptPushPayload(JSON.stringify(devicePayload), sub.p256dh, sub.auth);
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: `vapid t=${jwt}, k=${process.env.VAPID_PUBLIC_KEY}`,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "86400",
      Urgency: "normal",
    },
    body: body as any,
  });
  if (res.status === 404 || res.status === 410) {
    // Subscription is gone; prune it.
    await db.execute(sql`DELETE FROM push_subscriptions WHERE endpoint = ${sub.endpoint}`)
      .catch(() => {});
  }
}

/**
 * Send a push to each user who has it enabled for this type.
 * Never throws.
 */
export async function sendPushToUsers(
  db: any,
  userIds: (string | null | undefined)[],
  type: PushType,
  payload: PushPayload
): Promise<void> {
  try {
    if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return;
    const ids = [...new Set(userIds.filter(Boolean))] as string[];
    if (!ids.length) return;
    for (const userId of ids) {
      const prefRows: any = await db.execute(
        sql`SELECT enabled, prefs FROM push_preferences WHERE user_id = ${userId} LIMIT 1`
      );
      const pref = prefRows?.rows?.[0] ?? prefRows?.[0];
      // No preferences row = never opted in on any device; the
      // subscription check below is the real gate, defaults apply.
      if (!shouldSendPush(pref ? pref.enabled === true : true, pref?.prefs, type)) continue;
      await ensurePushSubscriptionEnvironment(db);
      const subRows: any = payload.environment
        ? await db.execute(
            sql`SELECT endpoint, p256dh, auth FROM push_subscriptions
                WHERE user_id = ${userId}
                  AND COALESCE(environment, 'production') = ${payload.environment}`
          )
        : await db.execute(
            sql`SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ${userId}`
          );
      const subs = subRows?.rows ?? subRows ?? [];
      for (const sub of subs) {
        await sendOne(db, sub, payload).catch((e) =>
          console.error("push send failed:", e?.message || e)
        );
      }
    }
  } catch (e: any) {
    // Pre-migration (42P01) and anything else: push is optional.
    if (e?.code !== "42P01") console.error("push skipped:", e?.message || e);
  }
}
