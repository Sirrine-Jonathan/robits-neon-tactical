import {
  ROLLOUT_POSTHOG_FLAGS,
  resolveRolloutFeature,
  rolloutConfigFromEnv,
  rolloutSnapshot,
  type FlagState,
  type RolloutFeature,
} from "../rollout";
import { useEffect, useState } from "react";
import { track } from "../analytics";
import { isPortalLocation } from "../portalMode";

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
 * Netlify stage decides. Narrowing is opt-in (default off): with
 * the stage flags at 0%, a known false flag must not block a stage
 * Netlify opened, so no rollout decide request is made at all
 * unless VITE_ROLLOUT_POSTHOG_NARROWING=true.
 */
export function posthogFlagState(feature: RolloutFeature): FlagState {
  if (feature === "arcade") return "enabled";
  // Portal embeds make no tracking/flag requests; stage decides.
  if (isPortalLocation()) return "unknown";
  if (!clientRolloutConfig.posthogNarrowing) return "unknown";
  const flag = ROLLOUT_POSTHOG_FLAGS[feature];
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
      .then((d) => { flagCache = d.featureFlags ?? {}; window.dispatchEvent(new Event("robits:rollout-flags")); })
      .catch(() => { flagCache = {}; window.dispatchEvent(new Event("robits:rollout-flags")); });
  }
  return "unknown";
}

export function isRolloutFeatureEnabled(feature: RolloutFeature): boolean {
  return resolveRolloutFeature(clientRolloutConfig, feature, posthogFlagState(feature)).enabled;
}

/** Consent-gated funnel signal; track() itself also enforces consent after PR #171. */
export function trackRolloutGateBlocked(feature: RolloutFeature): void {
  if (!consentGranted()) return;
  try {
    (track as any)("rollout_gate_blocked", {
      feature,
      stage: clientRolloutConfig.stage,
    });
  } catch {}
}

/** Re-renders when the consent-gated PostHog decide response lands. */
export function useRolloutFeature(feature: RolloutFeature): boolean {
  const [enabled, setEnabled] = useState(() => isRolloutFeatureEnabled(feature));
  useEffect(() => {
    const update = () => setEnabled(isRolloutFeatureEnabled(feature));
    update();
    window.addEventListener("robits:rollout-flags", update);
    return () => window.removeEventListener("robits:rollout-flags", update);
  }, [feature]);
  return enabled;
}
