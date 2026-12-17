import { describe, it, expect, beforeEach } from "vitest";
import {
  HAZARD_ANIMATIONS_STORAGE_KEY,
  hazardAnimationsEnabled,
  initHazardAnimations,
  setHazardAnimationsEnabled,
} from "./hazardAnimations";

describe("hazard animations setting", () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.hazardAnimations;
  });

  it("defaults to enabled", () => {
    expect(hazardAnimationsEnabled()).toBe(true);
    initHazardAnimations();
    expect(document.documentElement.dataset.hazardAnimations).toBe("on");
  });

  it("persists off and applies the data attribute the CSS keys on", () => {
    setHazardAnimationsEnabled(false);
    expect(localStorage.getItem(HAZARD_ANIMATIONS_STORAGE_KEY)).toBe("off");
    expect(hazardAnimationsEnabled()).toBe(false);
    expect(document.documentElement.dataset.hazardAnimations).toBe("off");
    initHazardAnimations();
    expect(document.documentElement.dataset.hazardAnimations).toBe("off");
  });

  it("persists back on", () => {
    setHazardAnimationsEnabled(false);
    setHazardAnimationsEnabled(true);
    expect(hazardAnimationsEnabled()).toBe(true);
    expect(document.documentElement.dataset.hazardAnimations).toBe("on");
  });
});
