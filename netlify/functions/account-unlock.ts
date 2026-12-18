import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { requireAuth, json } from "./utils/requireAuth";
import { apiRateLimit } from "./utils/rateLimit";
import {
  fetchEntitlement,
  issueInviteCodes,
  isMissingEntitlementSchemaError,
  listInviteCodes,
  redeemInviteCode,
} from "./utils/entitlement";
import { createUnlockCheckoutSession, stripeConfig } from "./utils/stripeUnlock";
import { ACCOUNT_UNLOCK_PRICE_LABEL, UNLOCK_COPY } from "../../src/accountUnlock";

/**
 * Account unlock (one-time $1.99, not a subscription).
 * GET                      -> entitlement status + invite-code summary
 * POST {action:"checkout"} -> { url } Stripe hosted Checkout redirect
 * POST {action:"redeem", code} -> redeem a single-use friend invite code
 * POST {action:"issue-invites"} -> issue this account's invite codes
 *                                 (plaintext returned once; hashes stored)
 * Entitlement itself flips only in stripe-webhook.ts / redeem above,
 * never from the Checkout success redirect.
 */
export const handler: Handler = async (event) => {
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Unauthorized." });
  const rl = apiRateLimit(event, "account-unlock", event.httpMethod === "GET" ? 30 : 10, userId);
  if (rl.response) return rl.response;

  const db = getDbClient();
  const config = stripeConfig();
  try {
    const status = await fetchEntitlement(db, userId);

    if (event.httpMethod === "GET") {
      let invites = null;
      if (status.schemaAvailable && status.unlocked) {
        invites = await listInviteCodes(db, userId).catch((e) => {
          if (isMissingEntitlementSchemaError(e)) return null;
          throw e;
        });
      }
      return json(200, {
        gateEnabled: status.gateEnabled,
        schemaAvailable: status.schemaAvailable,
        unlocked: status.unlocked,
        source: status.source,
        priceLabel: ACCOUNT_UNLOCK_PRICE_LABEL,
        checkoutConfigured: !!(config.secretKey && config.priceId),
        testMode: config.testMode,
        invites,
      });
    }

    if (event.httpMethod !== "POST") return json(405, { message: "Method Not Allowed" });
    let body: any;
    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return json(400, { message: "Invalid request body." });
    }

    if (!status.schemaAvailable) {
      return json(503, {
        message: "Account unlock is not set up on this deploy yet (database migration pending).",
        code: "unlock_not_configured",
      });
    }

    if (body.action === "checkout") {
      if (!status.gateEnabled) return json(400, { message: "Account unlock is not enabled on this deploy." });
      if (status.unlocked) return json(200, { alreadyUnlocked: true });
      if (!config.secretKey || !config.priceId) {
        return json(503, {
          message: "Checkout is not configured yet. Arcade mode and the tutorial remain free.",
          code: "checkout_not_configured",
        });
      }
      const me = (await db.select({ email: schema.users.email })
        .from(schema.users).where(eq(schema.users.userId, userId)).limit(1))[0];
      const origin =
        process.env.APP_URL?.replace(/\/$/, "") ||
        event.headers.origin ||
        `https://${event.headers.host || "robits.fun"}`;
      const session = await createUnlockCheckoutSession({
        config,
        userId,
        email: me?.email ?? null,
        origin,
      });
      return json(200, { url: session.url, testMode: config.testMode });
    }

    if (body.action === "redeem") {
      const result = await redeemInviteCode(db, userId, body.code);
      if (!result.ok) {
        const reason = (result as { reason: string }).reason;
        const message =
          reason === "invalid"
            ? "That does not look like a Robits invite code (ROBIT-XXXX-XXXX-XXXX)."
            : reason === "own-code"
              ? "That is one of your own invite codes. Share it with a friend instead."
              : "That invite code is not available. It may already have been used.";
        return json(400, { message, code: `invite_${reason}` });
      }
      return json(200, { unlocked: true, alreadyUnlocked: result.alreadyUnlocked });
    }

    if (body.action === "issue-invites") {
      if (!status.unlocked) {
        return json(403, { message: UNLOCK_COPY.lockedMessage, code: "account_locked", unlockUrl: "/unlock" });
      }
      const codes = await issueInviteCodes(db, userId);
      return json(200, { codes, invites: await listInviteCodes(db, userId) });
    }

    return json(400, { message: "action must be \"checkout\", \"redeem\", or \"issue-invites\"." });
  } catch (error: any) {
    console.error("account-unlock error:", error);
    return json(500, { message: "Server error", error: error.message });
  }
};
