/**
 * Privacy-first product analytics + feature flags.
 *
 * Nothing is sent unless BOTH gates pass:
 *   1. Env opt-in: VITE_ANALYTICS_PROVIDER=posthog and
 *      VITE_POSTHOG_KEY=<project key> (docs/ANALYTICS_FLAGS.md).
 *   2. Player consent (localStorage robits_analytics_consent).
 *      Unknown/denied consent, Do Not Track, and Global Privacy
 *      Control mean no capture, no flag decide request, and no
 *      anonymous id is created or stored.
 *
 * No SDK, no autocapture, no session replay, no person profiles
 * ($process_person_profile=false), no GeoIP. distinct_id is a
 * random anonymous UUID created only after consent, never a
 * username/email/account id, deleted on opt-out. Properties pass
 * sanitizeAnalyticsProps, which drops identifying keys and
 * free-text values so a careless call site cannot leak PII.
 */

export const ANALYTICS_EVENTS = [
  "landing_viewed", "page_viewed",
  "register_started", "register_completed", "register_failed",
  "tutorial_started", "tutorial_completed", "tutorial_skipped",
  "arcade_started", "arcade_completed",
  "unlock_viewed", "unlock_checkout_started",
  "unlock_checkout_returned", "unlock_completed",
  "invite_redeemed", "invite_redeem_failed",
  "lobby_viewed", "match_created", "match_joined",
  "match_started", "match_completed",
  "friend_added", "friend_removed",
  "account_deleted",
  "analytics_consent_granted", "analytics_consent_denied",
] as const;

export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];
export type AnalyticsConsent = "granted" | "denied" | "unknown";
type Props = Record<string, string | number | boolean | null | undefined>;

const env = (import.meta as any).env ?? {};
const providerName: string = env.VITE_ANALYTICS_PROVIDER ?? "none";
const posthogKey: string | undefined = env.VITE_POSTHOG_KEY;
const posthogHost: string = env.VITE_POSTHOG_HOST ?? "https://us.i.posthog.com";

export const CONSENT_STORAGE_KEY = "robits_analytics_consent";
const ANON_ID_KEY = "robits_anon_id";
export const CONSENT_CHANGE_EVENT = "robits:analytics-consent";

export const analyticsConfigured = (): boolean =>
  providerName === "posthog" && !!posthogKey;

/** Do Not Track or Global Privacy Control: a hard no. */
export function privacySignalOptOut(): boolean {
  try {
    const nav = navigator as any;
    return nav.doNotTrack === "1" || nav.globalPrivacyControl === true;
  } catch {
    return false;
  }
}

export function getAnalyticsConsent(): AnalyticsConsent {
  if (privacySignalOptOut()) return "denied";
  try {
    const stored = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (stored === "granted" || stored === "denied") return stored;
  } catch {}
  return "unknown";
}

export function setAnalyticsConsent(granted: boolean): void {
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, granted ? "granted" : "denied");
    if (!granted) localStorage.removeItem(ANON_ID_KEY);
  } catch {}
  try {
    window.dispatchEvent(new Event(CONSENT_CHANGE_EVENT));
  } catch {}
  // Record a grant only; a denial must not generate the traffic it
  // refuses. (analytics_consent_denied exists in the taxonomy for
  // server-side/aggregate counting, never sent from a denying client.)
  if (granted) track("analytics_consent_granted");
}

const BLOCKED_KEY =
  /(e-?mail|user_?name|password|token|secret|invite_?code|\bcode\b|target|^name$|_name$|^id$|_id$|game_?id|session|address|phone)/i;

/**
 * Only coarse, non-identifying properties survive: short strings
 * with no whitespace and no "@" (no free text, no emails), finite
 * numbers, booleans. Route templates ("/game/:gameId") pass; raw
 * ids and names are dropped by key.
 */
export function sanitizeAnalyticsProps(
  props?: Props
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!props) return out;
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined) continue;
    if (BLOCKED_KEY.test(key)) continue;
    if (typeof value === "number") {
      if (Number.isFinite(value)) out[key] = value;
    } else if (typeof value === "boolean") {
      out[key] = value;
    } else if (typeof value === "string") {
      if (value.length > 64 || /\s/.test(value) || value.includes("@")) continue;
      out[key] = value;
    }
  }
  return out;
}

/** Collapse identifying path segments so page views carry no ids. */
export function routeTemplateForPath(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return "/";
  const [head, ...rest] = parts;
  if (head === "game" && rest.length) return "/game/:gameId";
  if (head === "profile" && rest.length) return "/profile/:username";
  if (head === "bots" && rest.length) return "/bots/:name";
  if (head === "admin") return "/admin";
  return `/${head}`;
}

function anonymousDistinctId(): string | null {
  if (!analyticsConfigured() || getAnalyticsConsent() !== "granted") return null;
  try {
    let anon = localStorage.getItem(ANON_ID_KEY);
    if (!anon) {
      anon = crypto.randomUUID();
      localStorage.setItem(ANON_ID_KEY, anon);
    }
    return anon;
  } catch {
    return null;
  }
}

/**
 * Anonymous distinct_id for joining the Stripe webhook's
 * unlock_completed to this browser's funnel. Null unless analytics
 * is configured and consent granted; only then does checkout pass
 * it through Stripe session metadata.
 */
export const getAnalyticsDistinctId = (): string | null => anonymousDistinctId();

export function track(event: AnalyticsEvent, props?: Props): void {
  try {
    const distinctId = anonymousDistinctId();
    if (!distinctId) return;
    fetch(`${posthogHost}/capture/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        api_key: posthogKey,
        event,
        distinct_id: distinctId,
        properties: {
          ...sanitizeAnalyticsProps(props),
          $lib: "robits-internal",
          $process_person_profile: false,
          $geoip_disable: true,
        },
      }),
    }).catch(() => {});
  } catch {}
}

/** Landing is its own funnel step; other routes are page_viewed. */
export function trackPageView(pathname: string): void {
  const route = routeTemplateForPath(pathname);
  if (route === "/") track("landing_viewed", { route });
  else track("page_viewed", { route });
}

// Local flag overrides for dev/testing: VITE_FLAGS="flag_a,flag_b"
// or localStorage robits_flags JSON {"flag_a": true}. These never
// leave the browser, so they work without consent.
function localFlags(): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const f of String(env.VITE_FLAGS ?? "").split(",")) {
    if (f.trim()) out[f.trim()] = true;
  }
  try {
    Object.assign(out, JSON.parse(localStorage.getItem("robits_flags") ?? "{}"));
  } catch {}
  return out;
}

let cachedFlags: Record<string, boolean> | null = null;

export function isFlagEnabled(flag: string): boolean {
  try {
    const local = localFlags();
    if (flag in local) return !!local[flag];
    const distinctId = anonymousDistinctId();
    if (!distinctId) return false;
    if (cachedFlags && flag in cachedFlags) return !!cachedFlags[flag];
    if (!cachedFlags) {
      cachedFlags = {};
      fetch(`${posthogHost}/decide/?v=3`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: posthogKey, distinct_id: distinctId }),
      })
        .then((r) => r.json())
        .then((d) => { cachedFlags = d.featureFlags ?? {}; })
        .catch(() => {});
    }
    return false;
  } catch {
    return false;
  }
}

export const analyticsStatus = () => ({
  provider: providerName,
  configured: analyticsConfigured(),
  consent: getAnalyticsConsent(),
  privacySignalOptOut: privacySignalOptOut(),
  localFlags: localFlags(),
});
