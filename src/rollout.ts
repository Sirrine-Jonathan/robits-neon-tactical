/**
 * Staged public rollout (shared client + Netlify functions + tests).
 *
 * Netlify env is the ceiling and emergency kill switch:
 *   ROLLOUT_STAGE / VITE_ROLLOUT_STAGE = 0|1|2|3 (default 0)
 *   ROLLOUT_KILL_MULTIPLAYER / VITE_... = true
 *   ROLLOUT_KILL_PAID_UNLOCK / VITE_... = true
 *   ROLLOUT_KILL_PROMOTION / VITE_... = true
 *
 * Stage 0: arcade + tutorial only.
 * Stage 1: invited multiplayer (admin invite codes, friends, matches).
 * Stage 2: paid $1.99 unlock opens to the public.
 * Stage 3: promotion / multiplayer push.
 *
 * PostHog flag narrowing is opt-in and OFF by default
 * (ROLLOUT_POSTHOG_NARROWING / VITE_ROLLOUT_POSTHOG_NARROWING=true).
 * The created stage flags sit at 0%, so honoring a known-false flag
 * by default would block every analytics-consenting player from a
 * stage Netlify already opened (stage 1 invited multiplayer). Only
 * enable narrowing deliberately, after the flags carry real release
 * conditions. Even then flags may only narrow a stage the Netlify
 * env already allows: they can never raise the stage, override a
 * kill switch, or unlock paid checkout early. Unknown/offline/
 * no-consent flag state falls back to Netlify.
 */
export type RolloutStage = 0 | 1 | 2 | 3;
export type RolloutFeature = "arcade" | "multiplayer" | "paidUnlock" | "promotion";
export type FlagState = "enabled" | "disabled" | "unknown";

export const ROLLOUT_STAGE_NAMES: Record<RolloutStage, string> = {
  0: "Arcade beta",
  1: "Invited multiplayer",
  2: "Paid unlock",
  3: "Public promotion",
};

export const ROLLOUT_POSTHOG_FLAGS: Record<Exclude<RolloutFeature, "arcade">, string> = {
  multiplayer: "robits_stage1_invited_multiplayer",
  paidUnlock: "robits_stage2_paid_unlock",
  promotion: "robits_stage3_promotion_push",
};

const truthy = (value: unknown): boolean => value === true || value === "true" || value === "1";

export function parseRolloutStage(value: unknown): RolloutStage {
  const n = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  return n === 1 || n === 2 || n === 3 ? n : 0;
}

export interface RolloutConfig {
  stage: RolloutStage;
  killMultiplayer: boolean;
  killPaidUnlock: boolean;
  killPromotion: boolean;
  /** Opt-in only; default false. See header: 0% flags must not block. */
  posthogNarrowing: boolean;
}

export function rolloutConfigFromEnv(env: Record<string, unknown>): RolloutConfig {
  return {
    stage: parseRolloutStage(env.ROLLOUT_STAGE ?? env.VITE_ROLLOUT_STAGE),
    killMultiplayer: truthy(env.ROLLOUT_KILL_MULTIPLAYER ?? env.VITE_ROLLOUT_KILL_MULTIPLAYER),
    killPaidUnlock: truthy(env.ROLLOUT_KILL_PAID_UNLOCK ?? env.VITE_ROLLOUT_KILL_PAID_UNLOCK),
    killPromotion: truthy(env.ROLLOUT_KILL_PROMOTION ?? env.VITE_ROLLOUT_KILL_PROMOTION),
    posthogNarrowing: truthy(env.ROLLOUT_POSTHOG_NARROWING ?? env.VITE_ROLLOUT_POSTHOG_NARROWING),
  };
}

export interface RolloutDecision {
  feature: RolloutFeature;
  enabled: boolean;
  stage: RolloutStage;
  reason: "arcade-always" | "stage" | "below-stage" | "kill-switch" | "posthog-disabled";
}

const REQUIRED_STAGE: Record<RolloutFeature, RolloutStage> = {
  arcade: 0,
  multiplayer: 1,
  paidUnlock: 2,
  promotion: 3,
};

export function resolveRolloutFeature(
  config: RolloutConfig,
  feature: RolloutFeature,
  posthogFlag: FlagState = "unknown"
): RolloutDecision {
  if (feature === "arcade") {
    return { feature, enabled: true, stage: config.stage, reason: "arcade-always" };
  }
  const killed =
    (feature === "multiplayer" && config.killMultiplayer) ||
    (feature === "paidUnlock" && (config.killPaidUnlock || config.killMultiplayer)) ||
    (feature === "promotion" && (config.killPromotion || config.killMultiplayer));
  if (killed) return { feature, enabled: false, stage: config.stage, reason: "kill-switch" };
  if (config.stage < REQUIRED_STAGE[feature]) {
    return { feature, enabled: false, stage: config.stage, reason: "below-stage" };
  }
  if (config.posthogNarrowing && posthogFlag === "disabled") {
    return { feature, enabled: false, stage: config.stage, reason: "posthog-disabled" };
  }
  return { feature, enabled: true, stage: config.stage, reason: "stage" };
}

export function rolloutSnapshot(config: RolloutConfig) {
  return {
    stage: config.stage,
    stageName: ROLLOUT_STAGE_NAMES[config.stage],
    arcade: resolveRolloutFeature(config, "arcade").enabled,
    multiplayer: resolveRolloutFeature(config, "multiplayer").enabled,
    paidUnlock: resolveRolloutFeature(config, "paidUnlock").enabled,
    promotion: resolveRolloutFeature(config, "promotion").enabled,
    posthogNarrowing: config.posthogNarrowing,
    killSwitches: {
      multiplayer: config.killMultiplayer,
      paidUnlock: config.killPaidUnlock,
      promotion: config.killPromotion,
    },
  };
}

export function rolloutBlockedMessage(feature: RolloutFeature, stage: RolloutStage): string {
  if (feature === "paidUnlock") {
    return "Paid unlock is not open yet. Arcade mode and the tutorial are free; multiplayer is invite-only for now.";
  }
  if (feature === "promotion") return "Public promotion is not open yet.";
  return stage === 0
    ? "Multiplayer is invite-only during the arcade beta. Arcade mode and the tutorial are free."
    : "Multiplayer is temporarily paused. Arcade mode and the tutorial remain free.";
}
