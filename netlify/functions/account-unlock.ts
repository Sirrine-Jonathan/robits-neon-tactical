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
import { createUnlockCheckoutSession, resolveUnlockOrigin, stripeConfig } from "./utils/stripeUnlock";
import {
  ACCOUNT_UNLOCK_PRICE_LABEL,
  ROBITS_ADMIN_USERNAME,
  normalizeInviteBatchSize,
} from "../../src/accountUnlock";
import { rolloutResponseIfDisabled, serverRolloutSnapshot } from "./utils/rollout";

/**
 * Account unlock (one-time $1.99, not a subscription).
 * GET                      -> entitlement status + invite-code summary
 * POST {action:"checkout"} -> { url } Stripe hosted Checkout redirect
 * POST {action:"redeem", code} -> redeem a single-use invite code
 * POST {action:"issue-invites", count} -> ADMIN ONLY (Enirrisky):
 *                                 issue a batch of invite codes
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
    const meRow = (await db.select({ username: schema.users.username, email: schema.users.email })
      .from(schema.users).where(eq(schema.users.userId, userId)).limit(1))[0];
    const isAdmin = meRow?.username === ROBITS_ADMIN_USERNAME;

    if (event.httpMethod === "GET") {
      let invites = null;
      if (status.schemaAvailable && isAdmin) {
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
        // Test-mode is operator information; only the admin sees it.
        testMode: isAdmin ? config.testMode : false,
        isAdmin,
        rollout: serverRolloutSnapshot(),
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
      const rolloutBlocked = rolloutResponseIfDisabled("paidUnlock");
      if (rolloutBlocked) return rolloutBlocked;
      if (!status.gateEnabled) return json(400, { message: "Account unlock is not enabled on this deploy." });
      if (status.unlocked) return json(200, { alreadyUnlocked: true });
      if (!config.secretKey || !config.priceId) {
        return json(503, {
          message: "Checkout is not configured yet. Arcade mode and the tutorial remain free.",
          code: "checkout_not_configured",
        });
      }
      // Return to the deploy the player is actually on (preview /
      // branch / production); resolveUnlockOrigin allowlists the Host
      // and ignores a stale APP_URL when the Host is a Robits deploy.
      const origin = resolveUnlockOrigin(process.env, event.headers.host || event.headers.Host);
      const session = await createUnlockCheckoutSession({
        config,
        userId,
        email: meRow?.email ?? null,
        origin,
        // Anonymous analytics id, sent by the browser only after
        // consent; validated as a UUID before it reaches Stripe.
        analyticsDistinctId: body.analyticsDistinctId ?? null,
        // Challenge/invite destination; validated inside
        // createUnlockCheckoutSession before it reaches Stripe URLs.
        returnPath: body.next ?? null,
      });
      return json(200, { url: session.url, testMode: isAdmin ? config.testMode : false });
    }

    if (body.action === "redeem") {
      // Entitlement action, independent of the multiplayer kill switch
      // and of the unlock gate: redeeming always consumes the code.
      const result = await redeemInviteCode(db, userId, body.code);
      if (!result.ok) {
        const reason = (result as { reason: string }).reason;
        const message =
          reason === "invalid"
            ? "That does not look like a Robits invite code (ROBIT-XXXX-XXXX-XXXX)."
            : reason === "own-code"
              ? "That is one of your own invite codes. Give it to someone else instead."
              : "That invite code is not available. It may already have been used.";
        return json(400, { message, code: `invite_${reason}` });
      }
      return json(200, { unlocked: true, alreadyUnlocked: result.alreadyUnlocked });
    }

    if (body.action === "issue-invites") {
      // Only the admin gives away free accounts, even if the caller is
      // unlocked (paid/grandfathered). Checked server-side every time.
      if (!isAdmin) {
        return json(403, { message: "Only the Robits admin can issue invite codes.", code: "admin_only" });
      }
      // Normalize once, with the shared rule, and pass the normalized
      // count to the issuer so requested/partial always describe the
      // batch that was actually attempted.
      const requested = normalizeInviteBatchSize(body.count);
      const codes = await issueInviteCodes(db, userId, requested);
      if (codes.length < requested) {
        console.error(`issue-invites partial batch: issued ${codes.length} of ${requested}`);
      }
      return json(200, { codes, requested, partial: codes.length < requested, invites: await listInviteCodes(db, userId) });
    }

    return json(400, { message: "action must be \"checkout\", \"redeem\", or \"issue-invites\"." });
  } catch (error: any) {
    console.error("account-unlock error:", error);
    return json(500, { message: "Server error" });
  }
};
