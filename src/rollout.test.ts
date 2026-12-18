import { describe, expect, it } from "vitest";
import {
  parseRolloutStage,
  resolveRolloutFeature,
  rolloutConfigFromEnv,
  rolloutSnapshot,
  ROLLOUT_POSTHOG_FLAGS,
} from "./rollout";

describe("rollout stages", () => {
  it("uses the exact PostHog flag keys created for Robits", () => {
    expect(ROLLOUT_POSTHOG_FLAGS).toEqual({
      multiplayer: "robits_stage1_invited_multiplayer",
      paidUnlock: "robits_stage2_paid_unlock",
      promotion: "robits_stage3_promotion_push",
    });
  });

  it("defaults invalid stages to stage 0", () => {
    expect(parseRolloutStage(undefined)).toBe(0);
    expect(parseRolloutStage("banana")).toBe(0);
    expect(parseRolloutStage("9")).toBe(0);
    expect(parseRolloutStage("2")).toBe(2);
  });

  it("stage matrix opens features in order", () => {
    expect(rolloutSnapshot(rolloutConfigFromEnv({ ROLLOUT_STAGE: "0" }))).toMatchObject({
      arcade: true, multiplayer: false, paidUnlock: false, promotion: false,
    });
    expect(rolloutSnapshot(rolloutConfigFromEnv({ ROLLOUT_STAGE: "1" }))).toMatchObject({
      arcade: true, multiplayer: true, paidUnlock: false, promotion: false,
    });
    expect(rolloutSnapshot(rolloutConfigFromEnv({ ROLLOUT_STAGE: "2" }))).toMatchObject({
      arcade: true, multiplayer: true, paidUnlock: true, promotion: false,
    });
    expect(rolloutSnapshot(rolloutConfigFromEnv({ ROLLOUT_STAGE: "3" }))).toMatchObject({
      arcade: true, multiplayer: true, paidUnlock: true, promotion: true,
    });
  });

  it("kill switches win over stage and PostHog", () => {
    const config = rolloutConfigFromEnv({
      ROLLOUT_STAGE: "3",
      ROLLOUT_KILL_MULTIPLAYER: "true",
      ROLLOUT_KILL_PROMOTION: "1",
    });
    expect(resolveRolloutFeature(config, "multiplayer", "enabled").enabled).toBe(false);
    expect(resolveRolloutFeature(config, "paidUnlock", "enabled").enabled).toBe(false);
    expect(resolveRolloutFeature(config, "promotion", "enabled").enabled).toBe(false);
    expect(resolveRolloutFeature({ ...config, killPromotion: false }, "promotion", "enabled").enabled).toBe(false);
    expect(resolveRolloutFeature(config, "arcade", "disabled").enabled).toBe(true);
  });

  it("PostHog narrowing is opt-in: 0% flags do not block stage 1 by default", () => {
    const stage1 = rolloutConfigFromEnv({ ROLLOUT_STAGE: "1" });
    expect(stage1.posthogNarrowing).toBe(false);
    // Analytics-consenting player, stage flag at 0% (known false):
    // invited multiplayer stays open because narrowing is off.
    expect(resolveRolloutFeature(stage1, "multiplayer", "disabled").enabled).toBe(true);
    expect(resolveRolloutFeature(stage1, "paidUnlock", "enabled").enabled).toBe(false);
    expect(resolveRolloutFeature(stage1, "multiplayer", "unknown").enabled).toBe(true);
    expect(rolloutSnapshot(stage1).posthogNarrowing).toBe(false);
  });

  it("PostHog can narrow but never raise the Netlify stage when opted in", () => {
    const stage1 = rolloutConfigFromEnv({
      ROLLOUT_STAGE: "1",
      VITE_ROLLOUT_POSTHOG_NARROWING: "true",
    });
    expect(stage1.posthogNarrowing).toBe(true);
    expect(resolveRolloutFeature(stage1, "multiplayer", "disabled").reason).toBe("posthog-disabled");
    expect(resolveRolloutFeature(stage1, "paidUnlock", "enabled").enabled).toBe(false);
    expect(resolveRolloutFeature(stage1, "multiplayer", "unknown").enabled).toBe(true);
  });
});
