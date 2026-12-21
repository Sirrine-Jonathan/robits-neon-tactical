import {
  resolveRolloutFeature,
  rolloutBlockedMessage,
  rolloutConfigFromEnv,
  rolloutSnapshot,
  type RolloutFeature,
} from "../../../src/rollout";

export const serverRolloutConfig = (env: Record<string, unknown> = process.env) =>
  rolloutConfigFromEnv(env);
export const serverRolloutSnapshot = () => rolloutSnapshot(serverRolloutConfig());

/**
 * Server enforcement for staged rollout. Netlify env is authoritative;
 * PostHog client flags can narrow UI exposure but never grant server
 * access above the stage or past a kill switch.
 *
 * Every multiplayer mutation endpoint calls this, including the ones
 * that progress EXISTING matches (submit-moves, start-game,
 * rematch-opt-in), not just create/join: flipping
 * ROLLOUT_KILL_MULTIPLAYER (or dropping the stage) must actually stop
 * matches in flight, not merely stop new lobbies forming around them.
 * Singleplayer/arcade paths never call this. Reads (get-game-state,
 * list-games) and exits (leave/terminate) stay open so players can see
 * the paused state and leave.
 */
export function rolloutResponseIfDisabled(
  feature: RolloutFeature,
  env: Record<string, unknown> = process.env
) {
  const config = serverRolloutConfig(env);
  const decision = resolveRolloutFeature(config, feature);
  if (decision.enabled) return null;
  return {
    statusCode: 403,
    body: JSON.stringify({
      message: rolloutBlockedMessage(feature, config.stage),
      code: "rollout_gate",
      feature,
      stage: config.stage,
      reason: decision.reason,
    }),
    headers: { "Content-Type": "application/json" },
  };
}
