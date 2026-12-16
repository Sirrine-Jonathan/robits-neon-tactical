/**
 * Lightweight internal event + feature-flag abstraction.
 *
 * No provider is bundled and nothing is sent anywhere unless env
 * vars opt in (see docs/ANALYTICS_FLAGS.md). Recommended provider:
 * PostHog free tier (events + flags + experiments in one). The
 * provider hook is deliberately tiny so GrowthBook/Flagsmith can
 * slot in later without touching call sites.
 *
 * Privacy defaults: no autocapture, no session replay, no PII in
 * properties. Pass only coarse product events (game_created,
 * turn_locked, special_used) with non-identifying properties.
 */

type Props = Record<string, string | number | boolean | null | undefined>;

interface AnalyticsProvider {
  capture: (event: string, props?: Props) => void;
  isEnabled: (flag: string) => boolean;
}

const env = (import.meta as any).env ?? {};
const providerName: string = env.VITE_ANALYTICS_PROVIDER ?? "none";
const posthogKey: string | undefined = env.VITE_POSTHOG_KEY;
const posthogHost: string = env.VITE_POSTHOG_HOST ?? "https://us.i.posthog.com";

// Local flag overrides for dev/testing: VITE_FLAGS="flag_a,flag_b"
// or localStorage robits_flags JSON {"flag_a": true}.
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

const provider: AnalyticsProvider = {
  capture(event, props) {
    if (providerName !== "posthog" || !posthogKey) return;
    // Fire-and-forget capture API; no SDK dependency. distinct_id is
    // a rotating anonymous id, never username/email.
    let anon = localStorage.getItem("robits_anon_id");
    if (!anon) {
      anon = crypto.randomUUID();
      localStorage.setItem("robits_anon_id", anon);
    }
    fetch(`${posthogHost}/capture/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        api_key: posthogKey,
        event,
        distinct_id: anon,
        properties: { ...props, $lib: "robits-internal" },
      }),
    }).catch(() => {});
  },
  isEnabled(flag) {
    const local = localFlags();
    if (flag in local) return !!local[flag];
    if (providerName !== "posthog" || !posthogKey) return false;
    if (cachedFlags && flag in cachedFlags) return !!cachedFlags[flag];
    // Lazy-fetch flag decisions once; until loaded, default off.
    if (!cachedFlags) {
      cachedFlags = {};
      fetch(`${posthogHost}/decide/?v=3`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: posthogKey, distinct_id: "anonymous" }),
      })
        .then((r) => r.json())
        .then((d) => { cachedFlags = d.featureFlags ?? {}; })
        .catch(() => {});
    }
    return false;
  },
};

export function track(event: string, props?: Props): void {
  try { provider.capture(event, props); } catch {}
}

export function isFlagEnabled(flag: string): boolean {
  try { return provider.isEnabled(flag); } catch { return false; }
}

export const analyticsStatus = () => ({
  provider: providerName,
  configured: providerName === "posthog" && !!posthogKey,
  localFlags: localFlags(),
});
