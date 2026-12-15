import { isPresetPatternId } from "./patterns";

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
