/**
 * Server-side analytics capture (Stripe webhook unlock_completed).
 *
 * Consent model: the browser only sends its anonymous analytics
 * distinct_id through checkout when PostHog is configured AND the
 * player granted consent (src/analytics.ts). That id rides Stripe
 * session metadata; the webhook emits unlock_completed against it
 * only when present. No consent, no id, no event. The event carries
 * no user id, email, customer id, or payment identifiers.
 *
 * Env (Netlify, server-side; same public project key as the client):
 *   POSTHOG_PROJECT_KEY   phc_... project API key
 *   POSTHOG_HOST          optional, defaults to US cloud; set
 *                         https://eu.i.posthog.com for EU projects
 *
 * Like client events, server events carry host/environment: the
 * hostname of APP_URL (falling back to Netlify's URL) and the
 * environment derived from it, never a full URL or query.
 */

import { analyticsHostEnvironmentPropsFromUrl } from "../../../src/analyticsEnvironment";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only a well-formed anonymous UUID from checkout is trusted. */
export function validAnalyticsDistinctId(value: unknown): string | null {
  return typeof value === "string" && UUID_RE.test(value) ? value : null;
}

export async function captureServerEvent(
  event: string,
  distinctId: string | null,
  properties: Record<string, string | number | boolean> = {},
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  const apiKey = env.POSTHOG_PROJECT_KEY;
  if (!apiKey || !distinctId || !validAnalyticsDistinctId(distinctId)) {
    return false;
  }
  const host = env.POSTHOG_HOST || "https://us.i.posthog.com";
  try {
    const response = await fetchImpl(`${host}/capture/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Bounded so a slow PostHog can never stall the Stripe webhook
      // response; analytics loss is preferable to a Stripe retry.
      signal: AbortSignal.timeout(2000),
      body: JSON.stringify({
        api_key: apiKey,
        event,
        distinct_id: distinctId,
        properties: {
          ...properties,
          ...analyticsHostEnvironmentPropsFromUrl(env.APP_URL || env.URL),
          $lib: "robits-server",
          $process_person_profile: false,
          $geoip_disable: true,
        },
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
