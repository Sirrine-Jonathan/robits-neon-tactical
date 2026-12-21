import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { rolloutResponseIfDisabled } from "../netlify/functions/utils/rollout";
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

describe("server multiplayer kill switch", () => {
  it("403s multiplayer when killed or below stage, passes when open", () => {
    const killed = rolloutResponseIfDisabled("multiplayer", {
      ROLLOUT_STAGE: "3",
      ROLLOUT_KILL_MULTIPLAYER: "true",
    });
    expect(killed?.statusCode).toBe(403);
    expect(JSON.parse(killed!.body)).toMatchObject({
      code: "rollout_gate",
      feature: "multiplayer",
      reason: "kill-switch",
    });

    const belowStage = rolloutResponseIfDisabled("multiplayer", { ROLLOUT_STAGE: "0" });
    expect(belowStage?.statusCode).toBe(403);
    expect(JSON.parse(belowStage!.body).reason).toBe("below-stage");

    expect(rolloutResponseIfDisabled("multiplayer", { ROLLOUT_STAGE: "1" })).toBeNull();
    // Arcade is never gated, even with every kill switch on.
    expect(rolloutResponseIfDisabled("arcade", {
      ROLLOUT_STAGE: "0",
      ROLLOUT_KILL_MULTIPLAYER: "true",
    })).toBeNull();
  });

  it("every multiplayer mutation endpoint enforces it, including existing matches", () => {
    // Handlers need auth + DB to run, so this guards the wiring: the
    // kill switch must stop matches in flight (submit/start/rematch
    // opt-in), not only create/join. Removing a guard fails here.
    const guarded = [
      "create-game.ts",
      "join-game.ts",
      "invite-player.ts",
      "create-rematch.ts",
      "rematch-opt-in.ts",
      "start-game.ts",
      "submit-moves.ts",
      "check-turn-timeouts.ts",
    ];
    for (const file of guarded) {
      const source = readFileSync(`netlify/functions/${file}`, "utf8");
      expect(source, file).toContain('rolloutResponseIfDisabled("multiplayer")');
    }
    // submit-moves must stay open for singleplayer arcade games.
    const submit = readFileSync("netlify/functions/submit-moves.ts", "utf8");
    expect(submit).toMatch(/!game\.isSingleplayer[\s\S]*?rolloutResponseIfDisabled\("multiplayer"\)/);
    // Invite redemption is an entitlement action, not a multiplayer
    // session: the kill switch must not block redeeming a code.
    const unlock = readFileSync("netlify/functions/account-unlock.ts", "utf8");
    expect(unlock).not.toContain('rolloutResponseIfDisabled("multiplayer")');
  });
});
