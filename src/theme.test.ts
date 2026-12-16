import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_THEME,
  THEMES,
  THEME_STORAGE_KEY,
  applyTheme,
  getStoredTheme,
  initTheme,
  isThemeId,
  setTheme,
} from "./theme";

describe("themes", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    document.head.innerHTML = '<meta name="theme-color" content="#020617">';
  });

  it("offers three dark and three light themes, Neon Tactical first", () => {
    expect(THEMES.map((t) => t.id)).toEqual(["neon", "forge", "void", "daylight", "blueprint", "solar"]);
    expect(THEMES.filter((t) => t.mode === "dark")).toHaveLength(3);
    expect(THEMES.filter((t) => t.mode === "light")).toHaveLength(3);
    expect(DEFAULT_THEME).toBe("neon");
  });

  it("defaults to Neon Tactical with nothing stored", () => {
    expect(getStoredTheme()).toBe("neon");
    expect(initTheme()).toBe("neon");
    expect(document.documentElement.dataset.theme).toBe("neon");
  });

  it("persists the choice per device and applies it", () => {
    setTheme("blueprint");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("blueprint");
    expect(document.documentElement.dataset.theme).toBe("blueprint");
    expect(getStoredTheme()).toBe("blueprint");
    expect(
      document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
    ).toBe("#f4efe2");
  });

  it("falls back to the default for an unknown stored value", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "solarized");
    expect(isThemeId("solarized")).toBe(false);
    expect(getStoredTheme()).toBe("neon");
  });

  it("applyTheme only sets the data attribute and theme-color", () => {
    applyTheme("forge");
    expect(document.documentElement.dataset.theme).toBe("forge");
    expect(
      document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
    ).toBe("#16120d");
  });
});
