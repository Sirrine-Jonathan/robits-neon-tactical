import {
  resolveRolloutFeature,
  rolloutBlockedMessage,
  rolloutConfigFromEnv,
  rolloutSnapshot,
  type RolloutFeature,
} from "../../../src/rollout";
import { json } from "./requireAuth";

export const serverRolloutConfig = () => rolloutConfigFromEnv(process.env);
export const serverRolloutSnapshot = () => rolloutSnapshot(serverRolloutConfig());

/**
 * Server enforcement for staged rollout. Netlify env is authoritative;
 * PostHog client flags can narrow UI exposure but never grant server
 * access above the stage or past a kill switch.
 */
export function rolloutResponseIfDisabled(feature: RolloutFeature) {
  const config = serverRolloutConfig();
  const decision = resolveRolloutFeature(config, feature);
  if (decision.enabled) return null;
  return json(403, {
    message: rolloutBlockedMessage(feature, config.stage),
    code: "rollout_gate",
    feature,
    stage: config.stage,
    reason: decision.reason,
  });
}
