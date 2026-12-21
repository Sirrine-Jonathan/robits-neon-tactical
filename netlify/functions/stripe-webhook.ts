import type { Handler } from "@netlify/functions";
import { getDbClient } from "./utils/db";
import { json } from "./utils/requireAuth";
import {
  grantUnlockForStripeEvent,
  isMissingEntitlementSchemaError,
  recordStripeEventOnce,
  revokeUnlockForStripeEvent,
} from "./utils/entitlement";
import { interpretStripeEvent, stripeConfig, verifyStripeSignature } from "./utils/stripeUnlock";
import { captureServerEvent } from "./utils/serverAnalytics";

/**
 * Stripe webhook: the source of truth for paid unlocks.
 * Point a Stripe webhook endpoint at /.netlify/functions/stripe-webhook
 * with events: checkout.session.completed,
 * checkout.session.async_payment_succeeded, charge.refunded,
 * charge.dispute.created. Set STRIPE_WEBHOOK_SECRET to its signing
 * secret.
 *
 * Idempotency: the stripe_unlock_events ledger row is written in the
 * same db.batch transaction as the grant/revoke (see
 * grantUnlockForStripeEvent), never before it. A failure therefore
 * leaves no ledger row, the 500 makes Stripe retry, and the retry
 * actually applies the entitlement change instead of being swallowed
 * as a duplicate.
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { message: "Method Not Allowed" });
  const { webhookSecret } = stripeConfig();
  if (!webhookSecret) {
    return json(503, { message: "Stripe webhook is not configured." });
  }
  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body || "", "base64").toString("utf8")
    : event.body || "";
  const signature = event.headers["stripe-signature"] || event.headers["Stripe-Signature"];
  if (!verifyStripeSignature(rawBody, signature, webhookSecret)) {
    return json(400, { message: "Invalid Stripe signature." });
  }

  let stripeEvent: any;
  try {
    stripeEvent = JSON.parse(rawBody);
  } catch {
    return json(400, { message: "Invalid JSON." });
  }
  if (!stripeEvent?.id || !stripeEvent?.type) {
    return json(400, { message: "Stripe event id and type are required." });
  }
  const eventRef = { id: String(stripeEvent.id), type: String(stripeEvent.type) };

  const db = getDbClient();
  try {
    const action = interpretStripeEvent(stripeEvent);
    if (action.kind === "grant") {
      const { firstDelivery, affected } = await grantUnlockForStripeEvent(db, eventRef, action.userId, {
        customerId: action.customerId,
        paymentIntentId: action.paymentIntentId,
        checkoutSessionId: action.checkoutSessionId,
      });
      if (affected === 0) {
        // Unknown user: no ledger row was written, so 503 and let
        // Stripe retry (the users row may land after the webhook)
        // instead of acknowledging a paid unlock into the void.
        console.error(`Stripe unlock for unknown user ${action.userId} (event ${eventRef.id}); asking Stripe to retry.`);
        return json(503, { message: "Unlock target not found yet; retry." });
      }
      if (firstDelivery) {
        // Funnel completion, consent-joined via checkout metadata.
        // Fire-and-forget: analytics must never fail the webhook.
        await captureServerEvent("unlock_completed", action.analyticsDistinctId, {
          source: "stripe_webhook",
        }).catch(() => false);
      }
      return json(200, { received: true, duplicate: !firstDelivery });
    }
    if (action.kind === "revoke") {
      const { firstDelivery, affected } = await revokeUnlockForStripeEvent(db, eventRef, action);
      console.log(`Stripe ${eventRef.type} revoked ${affected} unlock(s) (event ${eventRef.id})`);
      return json(200, { received: true, duplicate: !firstDelivery });
    }
    const firstDelivery = await recordStripeEventOnce(db, eventRef.id, eventRef.type);
    return json(200, { received: true, duplicate: !firstDelivery });
  } catch (error: any) {
    // 503 (not 200) so Stripe retries after the migration/config lands
    // instead of the payment being acknowledged and lost. The ledger
    // is transactional with the grant/revoke, so the retry is not
    // treated as a duplicate.
    console.error("stripe-webhook error:", error);
    return json(isMissingEntitlementSchemaError(error) ? 503 : 500, {
      message: "Webhook handling failed; retry.",
    });
  }
};
