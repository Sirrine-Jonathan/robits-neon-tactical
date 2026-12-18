import type { Handler } from "@netlify/functions";
import { getDbClient } from "./utils/db";
import { json } from "./utils/requireAuth";
import {
  grantUnlock,
  isMissingEntitlementSchemaError,
  recordStripeEventOnce,
  revokeStripeUnlock,
} from "./utils/entitlement";
import { interpretStripeEvent, stripeConfig, verifyStripeSignature } from "./utils/stripeUnlock";
import { captureServerEvent } from "./utils/serverAnalytics";

/**
 * Stripe webhook: the source of truth for paid unlocks.
 * Point a Stripe webhook endpoint at /.netlify/functions/stripe-webhook
 * with events: checkout.session.completed,
 * checkout.session.async_payment_succeeded, charge.refunded,
 * charge.dispute.created. Set STRIPE_WEBHOOK_SECRET to its signing
 * secret. Deliveries are idempotent via stripe_unlock_events.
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

  const db = getDbClient();
  try {
    const firstDelivery = await recordStripeEventOnce(db, String(stripeEvent.id), String(stripeEvent.type));
    if (!firstDelivery) return json(200, { received: true, duplicate: true });

    const action = interpretStripeEvent(stripeEvent);
    if (action.kind === "grant") {
      const granted = await grantUnlock(db, action.userId, "stripe", {
        customerId: action.customerId,
        paymentIntentId: action.paymentIntentId,
        checkoutSessionId: action.checkoutSessionId,
      });
      if (!granted) console.error(`Stripe unlock for unknown user ${action.userId} (event ${stripeEvent.id})`);
      if (granted) {
        // Funnel completion, consent-joined via checkout metadata.
        // Fire-and-forget: analytics must never fail the webhook.
        await captureServerEvent("unlock_completed", action.analyticsDistinctId, {
          source: "stripe_webhook",
        }).catch(() => false);
      }
    } else if (action.kind === "revoke") {
      const revoked = await revokeStripeUnlock(db, action);
      console.log(`Stripe ${stripeEvent.type} revoked ${revoked} unlock(s) (event ${stripeEvent.id})`);
    }
    return json(200, { received: true });
  } catch (error: any) {
    // 503 (not 200) so Stripe retries after the migration/config lands
    // instead of the payment being acknowledged and lost.
    console.error("stripe-webhook error:", error);
    return json(isMissingEntitlementSchemaError(error) ? 503 : 500, {
      message: "Webhook handling failed; retry.",
    });
  }
};
