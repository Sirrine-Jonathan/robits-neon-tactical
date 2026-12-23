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

  it("oil is white on dark tiles and black on light tiles, outlined like walls", () => {
    const css = readFileSync("src/index.css", "utf8");
    const block = (theme?: string) => {
      const start = theme ? css.indexOf(`:root[data-theme="${theme}"]`) : css.indexOf(":root {");
      return css.slice(start, css.indexOf("}", start));
    };
    // Dark themes: white fill. Light themes: black fill.
    expect(block()).toContain("--oil-fill: #ffffff");
    for (const t of ["forge", "void"]) expect(block(t)).toContain("--oil-fill: #ffffff");
    for (const t of ["daylight", "blueprint", "solar"]) expect(block(t)).toContain("--oil-fill: #000000");
    // Outline matches each theme's wall-line color (slate-400).
    for (const t of ["forge", "void", "daylight", "blueprint", "solar"]) {
      const b = block(t);
      const wall = b.match(/--color-slate-400: (#[0-9a-f]+)/)?.[1];
      expect(wall).toBeTruthy();
      expect(b).toContain(`--oil-stroke: ${wall}`);
    }
    expect(block()).toContain("--oil-stroke: #94a3b8");
  });

  it("persists back on", () => {
    setHazardAnimationsEnabled(false);
    setHazardAnimationsEnabled(true);
    expect(hazardAnimationsEnabled()).toBe(true);
    expect(document.documentElement.dataset.hazardAnimations).toBe("on");
  });
});
