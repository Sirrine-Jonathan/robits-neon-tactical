import { isPresetPatternId } from "./patterns";
import { isShipShapeId } from "./shapes";

/**
 * Device-local preset pattern choice. Presets are bundled with the
 * app, so they work with no database migration and no S3 config:
 * the pick is saved in localStorage (per username, per device),
 * applied to your own robot immediately, and synced to the
 * users.pattern_preset column once that migration has run.
 */
const keyFor = (username: string | null | undefined) =>
  `robits_pattern_preset:${(username || "operator").toLowerCase()}`;

export function getLocalPresetPattern(
  username: string | null | undefined
): string | null {
  try {
    const value = localStorage.getItem(keyFor(username));
    return value && isPresetPatternId(value) ? value : null;
  } catch {
    return null;
  }
}

export function setLocalPresetPattern(
  username: string | null | undefined,
  presetId: string | null
): void {
  try {
    if (presetId && isPresetPatternId(presetId)) {
      localStorage.setItem(keyFor(username), presetId);
    } else {
      localStorage.removeItem(keyFor(username));
    }
  } catch {
    // Storage unavailable (private mode etc.): the server copy,
    // once the column exists, is the fallback.
  }
}


/** Device-local ship shape, same pre-migration story as presets. */
const shapeKeyFor = (username: string | null | undefined) =>
  `robits_robot_shape:${(username || "operator").toLowerCase()}`;

export function getLocalRobotShape(
  username: string | null | undefined
): string | null {
  try {
    const value = localStorage.getItem(shapeKeyFor(username));
    return value && isShipShapeId(value) ? value : null;
  } catch {
    return null;
  }
}

export function setLocalRobotShape(
  username: string | null | undefined,
  shapeId: string | null
): void {
  try {
    if (shapeId && isShipShapeId(shapeId)) {
      localStorage.setItem(shapeKeyFor(username), shapeId);
    } else {
      localStorage.removeItem(shapeKeyFor(username));
    }
  } catch {
    // Storage unavailable: server copy is the fallback.
  }
}
