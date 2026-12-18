import {
  ROLLOUT_POSTHOG_FLAGS,
  resolveRolloutFeature,
  rolloutConfigFromEnv,
  rolloutSnapshot,
  type FlagState,
  type RolloutFeature,
} from "../rollout";
import { track } from "../analytics";

const env = (import.meta as any).env ?? {};
export const clientRolloutConfig = rolloutConfigFromEnv(env);
export const clientRollout = rolloutSnapshot(clientRolloutConfig);

function consentGranted(): boolean {
  try {
    const nav = navigator as any;
    if (nav.doNotTrack === "1" || nav.globalPrivacyControl === true) return false;
    return localStorage.getItem("robits_analytics_consent") === "granted";
  } catch {
    return false;
  }
}

let flagCache: Record<string, boolean> | null = null;
let flagPromise: Promise<void> | null = null;

/**
 * PostHog decide is consent-gated like analytics. No consent, no
 * provider, offline, or a missing flag all mean "unknown", and the
 * Netlify stage decides. A known false flag narrows the rollout.
 */
export function posthogFlagState(feature: RolloutFeature): FlagState {
  if (feature === "arcade") return "enabled";
  const flag = ROLLOUT_POSTHOG_FLAGS[feature];
  try {
    const local = JSON.parse(localStorage.getItem("robits_flags") ?? "{}");
    if (flag in local) return local[flag] ? "enabled" : "disabled";
  } catch {}
  if (env.VITE_ANALYTICS_PROVIDER !== "posthog" || !env.VITE_POSTHOG_KEY || !consentGranted()) {
    return "unknown";
  }
  if (flagCache && flag in flagCache) return flagCache[flag] ? "enabled" : "disabled";
  if (!flagPromise) {
    const host = env.VITE_POSTHOG_HOST ?? "https://us.i.posthog.com";
    let distinctId = localStorage.getItem("robits_anon_id");
    if (!distinctId) {
      distinctId = crypto.randomUUID();
      localStorage.setItem("robits_anon_id", distinctId);
    }
    flagPromise = fetch(`${host}/decide/?v=3`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: env.VITE_POSTHOG_KEY, distinct_id: distinctId }),
    })
      .then((r) => r.json())
      .then((d) => { flagCache = d.featureFlags ?? {}; })
      .catch(() => { flagCache = {}; });
  }
  return "unknown";
}

export function isRolloutFeatureEnabled(feature: RolloutFeature): boolean {
  return resolveRolloutFeature(clientRolloutConfig, feature, posthogFlagState(feature)).enabled;
}

/** Consent-gated funnel signal; track() itself also enforces consent after PR #171. */
export function trackRolloutGateBlocked(feature: RolloutFeature): void {
  try {
    (track as any)("rollout_gate_blocked", {
      feature,
      stage: clientRolloutConfig.stage,
    });
  } catch {}
}
