import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import { validAnalyticsDistinctId } from "./serverAnalytics";
import { safeUnlockReturnPath } from "../../../src/utils/returnTo";
import {
  ACCOUNT_UNLOCK_PRICE_CENTS,
  ACCOUNT_UNLOCK_PRICE_LABEL,
} from "../../../src/accountUnlock";

/**
 * Stripe hosted Checkout + webhook handling for the one-time account
 * unlock, using Stripe's REST API directly (no SDK dependency).
 *
 * The webhook is the source of truth: entitlement flips only on a
 * signature-verified `checkout.session.completed` with
 * payment_status=paid, never on the browser success redirect. Refunds
 * and disputes revoke.
 *
 * Required env (Netlify, server-side only, never committed):
 *   STRIPE_SECRET_KEY        sk_test_... on preview, sk_live_... later
 *   STRIPE_WEBHOOK_SECRET    whsec_... for the webhook endpoint
 *   STRIPE_UNLOCK_PRICE_ID   price_... for "Robits Account Unlock
 *                            (one-time)" ($2.99). In test mode only, the
 *                            known test price below is the fallback.
 *   ACCOUNT_UNLOCK_ENABLED   "true" turns the gate on (after migration)
 *   STRIPE_AUTOMATIC_TAX_ENABLED  "true" sends automatic_tax[enabled]
 *                            on Checkout. Leave unset/false until Stripe
 *                            Tax is set up in the dashboard (head office,
 *                            product tax code, price tax_behavior, and an
 *                            active registration where tax is collected);
 *                            enabling it before that can error Checkout.
 */

export const STRIPE_TEST_UNLOCK_PRICE_ID = "price_1UsWjkApiliKVL0o5jWHyq5w";

export interface StripeConfig {
  secretKey: string | null;
  webhookSecret: string | null;
  priceId: string | null;
  testMode: boolean;
  automaticTax?: boolean;
}

export function stripeConfig(env: NodeJS.ProcessEnv = process.env): StripeConfig {
  const secretKey = env.STRIPE_SECRET_KEY || null;
  const testMode = !!secretKey && /^(sk|rk)_test_/.test(secretKey);
  return {
    secretKey,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET || null,
    priceId: env.STRIPE_UNLOCK_PRICE_ID || (testMode ? STRIPE_TEST_UNLOCK_PRICE_ID : null),
    testMode,
    automaticTax: env.STRIPE_AUTOMATIC_TAX_ENABLED === "true",
  };
}

/**
 * Hosts that may steer Stripe Checkout success/cancel redirects:
 * production, and this site's own Netlify deploy hosts (branch deploys
 * like dev--robits.netlify.app, deploy previews like
 * deploy-preview-123--robits.netlify.app, unique deploy URLs). The
 * `--robits` suffix is this site's namespace, so a matching host can
 * only ever be a Robits deploy, never an attacker origin.
 */
const ROBITS_HOST_PATTERN = /^(?:robits\.fun|www\.robits\.fun|robits\.netlify\.app|[a-z0-9][a-z0-9-]*--robits\.netlify\.app)$/;

export function isRobitsHost(host: string | null | undefined): boolean {
  if (!host) return false;
  // Strip any port; Netlify hosts never carry one in practice.
  const hostname = host.trim().toLowerCase().split(":")[0];
  return ROBITS_HOST_PATTERN.test(hostname);
}

function httpsOriginOf(value: string | null | undefined): string | null {
  try {
    const url = new URL(value || "");
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * Checkout return origin. The request Host wins when it is a Robits
 * host (allowlist above): on a deploy preview or branch deploy the
 * player must return to that same deploy, and a stale APP_URL pinned
 * in Netlify env (e.g. last PR's preview, or production) must not
 * send them elsewhere. Netlify does not expose DEPLOY_PRIME_URL /
 * DEPLOY_URL to functions at runtime (only URL/SITE_NAME/SITE_ID), so
 * the routed Host is the deploy signal available here; the allowlist
 * is what makes trusting it safe, since a spoofed Host can at worst
 * name another Robits deploy.
 *
 * Without a Robits Host, APP_URL (HTTPS, origin only; a path is
 * ignored) is the configured override, then Netlify's URL (main site
 * address) when it is a Robits host, then production.
 */
export function resolveUnlockOrigin(
  env: NodeJS.ProcessEnv = process.env,
  requestHost?: string | null
): string {
  if (isRobitsHost(requestHost)) {
    return `https://${requestHost!.trim().toLowerCase().split(":")[0]}`;
  }
  const configured = httpsOriginOf(env.APP_URL);
  if (configured) return configured;
  const siteUrl = httpsOriginOf(env.URL);
  if (siteUrl && isRobitsHost(new URL(siteUrl).hostname)) return siteUrl;
  return "https://robits.fun";
}

function allowedCheckoutOrigin(origin: string, env: NodeJS.ProcessEnv = process.env): string {
  const configured = resolveUnlockOrigin(env);
  const parsed = httpsOriginOf(origin);
  if (parsed && (parsed === configured || isRobitsHost(new URL(parsed).hostname))) {
    return parsed;
  }
  return configured;
}

/**
 * Verifies a Stripe-Signature header (t=...,v1=...) against the raw
 * request body. Rejects stale timestamps to blunt replay.
 */
export function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string | undefined | null,
  webhookSecret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
  toleranceSeconds = 300
): boolean {
  if (!signatureHeader) return false;
  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of signatureHeader.split(",")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq);
    const value = part.slice(eq + 1);
    if (key === "t") timestamp = Number(value);
    if (key === "v1" && value) signatures.push(value);
  }
  // Explicit null/NaN guard: a falsy check would also reject a
  // (theoretical) timestamp of 0 for the wrong reason.
  if (timestamp === null || !Number.isFinite(timestamp) || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) return false;
  const expected = createHmac("sha256", webhookSecret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expected, "utf8");
  return signatures.some((sig) => {
    const sigBuf = Buffer.from(sig, "utf8");
    return sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf);
  });
}

export type StripeUnlockAction =
  | { kind: "grant"; userId: string; customerId: string | null; paymentIntentId: string | null; checkoutSessionId: string; analyticsDistinctId: string | null }
  | { kind: "revoke"; paymentIntentId: string | null; customerId: string | null }
  | { kind: "ignore"; reason: string };

const idOf = (value: any): string | null =>
  typeof value === "string" ? value : value?.id ?? null;

/** Pure interpretation of a verified Stripe event. */
export function interpretStripeEvent(event: any): StripeUnlockAction {
  const object = event?.data?.object ?? {};
  switch (event?.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      if (object.payment_status !== "paid") {
        return { kind: "ignore", reason: `payment_status=${object.payment_status}` };
      }
      const userId = object.metadata?.user_id || object.client_reference_id;
      if (!userId) return { kind: "ignore", reason: "no user_id metadata" };
      return {
        kind: "grant",
        userId: String(userId),
        customerId: idOf(object.customer),
        paymentIntentId: idOf(object.payment_intent),
        checkoutSessionId: String(object.id),
        // Present only when the player consented to analytics in
        // the browser; joins webhook unlock_completed to that funnel.
        analyticsDistinctId: validAnalyticsDistinctId(object.metadata?.analytics_distinct_id),
      };
    }
    case "charge.refunded":
      return {
        kind: "revoke",
        paymentIntentId: idOf(object.payment_intent),
        customerId: idOf(object.customer),
      };
    case "charge.dispute.created": {
      // Stripe's Dispute.payment_intent is nullable. Checkout card payments
      // populate it; if it is absent, an expanded charge can still carry
      // the payment intent/customer used to find the unlock to revoke.
      const charge = object.charge && typeof object.charge === "object" ? object.charge : {};
      return {
        kind: "revoke",
        paymentIntentId: idOf(object.payment_intent) ?? idOf(charge.payment_intent),
        customerId: idOf(object.customer) ?? idOf(charge.customer),
      };
    }
    default:
      return { kind: "ignore", reason: `unhandled type ${event?.type}` };
  }
}

/**
 * Stripe return URL for the unlock page. A validated challenge/invite
 * `next` rides along so a successful (or cancelled) checkout lands
 * back on /unlock with the destination intact, and UnlockPage can
 * auto-continue to it once the webhook grant is confirmed. Unsafe
 * values are dropped entirely.
 */
export function unlockReturnUrl(origin: string, result: "success" | "cancelled", returnPath?: unknown): string {
  const next = safeUnlockReturnPath(returnPath);
  const base = `${origin}/unlock?checkout=${result}`;
  return next ? `${base}&next=${encodeURIComponent(next)}` : base;
}

/** Creates a hosted Checkout session; returns its redirect URL. */
export async function createUnlockCheckoutSession(opts: {
  config: StripeConfig;
  userId: string;
  email?: string | null;
  origin: string;
  /** Challenge/invite destination to return to after unlock. Validated
   *  server-side; anything unsafe is dropped, never echoed. */
  returnPath?: unknown;
  analyticsDistinctId?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<{ url: string; sessionId: string }> {
  const { config, userId, email } = opts;
  const origin = allowedCheckoutOrigin(opts.origin);
  if (!config.secretKey || !config.priceId) {
    throw new Error("Stripe is not configured (STRIPE_SECRET_KEY / STRIPE_UNLOCK_PRICE_ID).");
  }
  const form = new URLSearchParams({
    mode: "payment",
    "line_items[0][price]": config.priceId,
    "line_items[0][quantity]": "1",
    client_reference_id: userId,
    "metadata[user_id]": userId,
    "payment_intent_data[metadata][user_id]": userId,
    success_url: unlockReturnUrl(origin, "success", opts.returnPath),
    cancel_url: unlockReturnUrl(origin, "cancelled", opts.returnPath),
  });
  if (config.automaticTax) form.set("automatic_tax[enabled]", "true");
  if (email) form.set("customer_email", email);
  const analyticsDistinctId = validAnalyticsDistinctId(opts.analyticsDistinctId);
  if (analyticsDistinctId) form.set("metadata[analytics_distinct_id]", analyticsDistinctId);
  const response = await (opts.fetchImpl ?? fetch)("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
      // Fresh key per checkout attempt: reusing one key for 24h can return
      // an abandoned/expired session instead of a usable new Checkout page.
      "Idempotency-Key": `robits-unlock-${userId}-${config.priceId}-${new Date().toISOString().slice(0, 10)}-${randomUUID()}`,
    },
    body: form.toString(),
  });
  const data: any = await response.json().catch(() => ({}));
  if (!response.ok || !data.url) {
    throw new Error(data?.error?.message || `Stripe checkout failed (${response.status}).`);
  }
  // Fail closed on price drift: the advertised label and the price
  // id in env are configured separately, so a stale old-price id
  // (or a future price change without a copy update) must never
  // reach a player. amount_subtotal is pre-tax, so exclusive-tax
  // checkout still matches. The unpaid session simply expires.
  if (data.amount_subtotal !== ACCOUNT_UNLOCK_PRICE_CENTS || data.currency !== "usd") {
    console.error(
      `Stripe unlock price mismatch: session ${data.id} subtotal ` +
        `${data.amount_subtotal} ${data.currency}, expected ` +
        `${ACCOUNT_UNLOCK_PRICE_CENTS} usd (${ACCOUNT_UNLOCK_PRICE_LABEL}). ` +
        `Check STRIPE_UNLOCK_PRICE_ID for this deploy context.`
    );
    throw new Error("Checkout is not configured yet. Arcade mode and the tutorial remain free.");
  }
  return { url: data.url, sessionId: data.id };
}
