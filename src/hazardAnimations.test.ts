import { readFileSync } from "fs";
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

  it("oil drip teleports off-tile invisibly so it never flashes through center", () => {
    const css = readFileSync("src/index.css", "utf8");
    const keyframes = css.match(/@keyframes hazard-slick-drip \{([\s\S]*?)\n\}/)?.[1] ?? "";
    expect(keyframes).toMatch(/--slick-exit[^}]*opacity: 0/);
    expect(keyframes).toMatch(/--slick-enter[^}]*opacity: 0/);
  });

  it("persists back on", () => {
    setHazardAnimationsEnabled(false);
    setHazardAnimationsEnabled(true);
    expect(hazardAnimationsEnabled()).toBe(true);
    expect(document.documentElement.dataset.hazardAnimations).toBe("on");
  });
});
