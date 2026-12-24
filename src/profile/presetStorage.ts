import { clampPatternScale, isPresetPatternId, validPatternColor, type PatternStyle } from "./patterns";
import { isShipShapeId } from "./shapes";

/**
 * Robot appearance (preset pattern, ship shape, pattern style)
 * storage rules:
 *
 * - Signed in, the database is the source of truth everywhere,
 *   arcade included. localStorage is only a cache of the DB copy:
 *   it is overwritten from the DB on sign-in/session restore and
 *   on profile load, and updated on every change so signed-out
 *   play on this device keeps the same robot.
 * - Signed out, localStorage (the guest/"operator" keys) is the
 *   only copy and drives the arcade robot.
 * - Pre-migration databases (appearance columns absent) are the
 *   one exception: the device copy stands and syncs up later.
 *
 * Writes for a username also mirror to the guest keys, so signing
 * out does not change the robot.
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
      localStorage.setItem(keyFor(null), presetId);
    } else {
      localStorage.removeItem(keyFor(username));
      localStorage.removeItem(keyFor(null));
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
      localStorage.setItem(shapeKeyFor(null), shapeId);
    } else {
      localStorage.removeItem(shapeKeyFor(username));
      localStorage.removeItem(shapeKeyFor(null));
    }
  } catch {
    // Storage unavailable: server copy is the fallback.
  }
}

/** Device-local pattern style (scale + background/foreground colors). */
const styleKeyFor = (username: string | null | undefined) =>
  `robits_pattern_style:${(username || "operator").toLowerCase()}`;

export function getLocalPatternStyle(
  username: string | null | undefined
): Required<PatternStyle> {
  try {
    const raw = localStorage.getItem(styleKeyFor(username));
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      patternScale: clampPatternScale(parsed.patternScale),
      patternBg: validPatternColor(parsed.patternBg) ? parsed.patternBg : null,
      patternFg: validPatternColor(parsed.patternFg) ? parsed.patternFg : null,
    };
  } catch {
    return { patternScale: 0, patternBg: null, patternFg: null };
  }
}

export function setLocalPatternStyle(
  username: string | null | undefined,
  style: PatternStyle
): void {
  try {
    const value = JSON.stringify({
      patternScale: clampPatternScale(style.patternScale),
      patternBg: validPatternColor(style.patternBg) ? style.patternBg : null,
      patternFg: validPatternColor(style.patternFg) ? style.patternFg : null,
    });
    localStorage.setItem(styleKeyFor(username), value);
    localStorage.setItem(styleKeyFor(null), value);
  } catch {
    // Storage unavailable: server copy is the fallback.
  }
}

/** Full robot appearance as stored in the database. */
export interface RobotAppearance {
  patternPreset: string | null;
  robotShape: string | null;
  patternScale: number | null;
  patternBg: string | null;
  patternFg: string | null;
}

/**
 * Overwrite the device copy with the database copy (sign-in,
 * session restore, profile load). DB nulls clear stale local
 * picks: signed in, the DB wins even when it says "solid/default".
 * Pass available=false for pre-migration databases, where the
 * device copy is the only copy and must stand.
 */
export function syncLocalAppearanceFromDb(
  username: string | null | undefined,
  appearance: Partial<RobotAppearance> | null | undefined,
  available = true
): void {
  if (!available || !appearance) return;
  if ("patternPreset" in appearance) {
    setLocalPresetPattern(username, appearance.patternPreset ?? null);
  }
  if ("robotShape" in appearance) {
    setLocalRobotShape(username, appearance.robotShape ?? null);
  }
  if (
    "patternScale" in appearance ||
    "patternBg" in appearance ||
    "patternFg" in appearance
  ) {
    setLocalPatternStyle(username, {
      patternScale: appearance.patternScale ?? 0,
      patternBg: appearance.patternBg ?? null,
      patternFg: appearance.patternFg ?? null,
    });
  }
}

/** Device copy as a full appearance (signed-out play). */
export function getLocalAppearance(
  username: string | null | undefined
): RobotAppearance {
  const style = getLocalPatternStyle(username);
  return {
    patternPreset: getLocalPresetPattern(username),
    robotShape: getLocalRobotShape(username),
    patternScale: style.patternScale,
    patternBg: style.patternBg,
    patternFg: style.patternFg,
  };
}
