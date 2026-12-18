export const HAZARD_ANIMATIONS_STORAGE_KEY = "robits_hazard_animations";

/** Hazard/coin/spawner animations default on; the setting persists per device. */
export function hazardAnimationsEnabled(): boolean {
  try {
    return localStorage.getItem(HAZARD_ANIMATIONS_STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function applyHazardAnimations(enabled: boolean): void {
  document.documentElement.dataset.hazardAnimations = enabled ? "on" : "off";
}

export function setHazardAnimationsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(HAZARD_ANIMATIONS_STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // Storage unavailable; still apply for this session.
  }
  applyHazardAnimations(enabled);
}

export function initHazardAnimations(): void {
  applyHazardAnimations(hazardAnimationsEnabled());
}
