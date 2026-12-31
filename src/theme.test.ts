import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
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

  it("offers four dark and four light themes, Neon Tactical first", () => {
    expect(THEMES.map((t) => t.id)).toEqual(["neon", "forge", "void", "verdant", "daylight", "blueprint", "solar", "verdant-light"]);
    expect(THEMES.filter((t) => t.mode === "dark")).toHaveLength(4);
    expect(THEMES.filter((t) => t.mode === "light")).toHaveLength(4);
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

describe("theme contrast (WCAG AA)", () => {
  // Parse the palette blocks out of index.css and check every
  // 300-500 accent shade (the shades used as text) against both
  // panel backgrounds. This is the audit that caught Daylight
  // Circuit's near-white text; keep it green.
  const css = readFileSync("src/index.css", "utf8");
  const lum = (hex: string) => {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };

  it.each(["forge", "void", "verdant", "daylight", "blueprint", "solar", "verdant-light"])(
    "%s text shades meet AA on panel backgrounds",
    (theme) => {
      const block = css.match(new RegExp(`:root\\[data-theme="${theme}"\\] \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "";
      const vars = Object.fromEntries(
        [...block.matchAll(/(--color-[\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]])
      );
      const panels = [vars["--color-slate-900"], vars["--color-slate-950"]];
      const failures = Object.entries(vars)
        .filter(([k]) => ["300", "400", "500"].includes(k.split("-").pop()!))
        .filter(([, v]) => Math.min(...panels.map((bg) => ratio(v, bg))) < 4.5)
        .map(([k, v]) => `${k}=${v}`);
      expect(failures).toEqual([]);
    }
  );

  it.each(["forge", "void", "verdant", "daylight", "blueprint", "solar", "verdant-light"])(
    "%s ink, muted text, focus, and danger meet AA/non-text contrast",
    (theme) => {
      const block = css.match(new RegExp(`:root\\[data-theme="${theme}"\\] \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "";
      const vars = Object.fromEntries(
        [...block.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]])
      );
      const panels = [vars["--theme-bg"], vars["--color-slate-900"], vars["--color-slate-950"]];
      expect(panels.every((v) => /^#[0-9a-fA-F]{6}$/.test(v ?? "")), `${theme} panels parsed`).toBe(true);
      for (const key of ["--theme-ink", "--theme-muted-text"]) {
        expect(Math.min(...panels.map((bg) => ratio(vars[key], bg))), `${theme} ${key}`).toBeGreaterThanOrEqual(4.5);
      }
      // Focus indicators are non-text UI: WCAG AA requires 3:1.
      expect(Math.min(...panels.map((bg) => ratio(vars["--theme-focus"], bg))), `${theme} focus`).toBeGreaterThanOrEqual(3);
      expect(ratio(vars["--danger-fg"], vars["--danger"]), `${theme} danger`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(vars["--danger-fg"], vars["--danger-hover"]), `${theme} danger hover`).toBeGreaterThanOrEqual(4.5);
    }
  );

  it("neon default ink, muted text, focus, and danger meet contrast", () => {
    const block = css.match(/:root \{([\s\S]*?)\}/)?.[1] ?? "";
    const vars = Object.fromEntries(
      [...block.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]])
    );
    expect(["--theme-ink", "--theme-muted-text", "--theme-focus", "--danger", "--danger-hover", "--danger-fg"].every((k) => /^#[0-9a-fA-F]{6}$/.test(vars[k] ?? ""))).toBe(true);
    for (const bg of ["#020617", "#0f172a"]) {
      expect(ratio(vars["--theme-ink"], bg)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(vars["--theme-muted-text"], bg)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(vars["--theme-focus"], bg)).toBeGreaterThanOrEqual(3);
    }
    expect(ratio(vars["--danger-fg"], vars["--danger"])).toBeGreaterThanOrEqual(4.5);
    expect(ratio(vars["--danger-fg"], vars["--danger-hover"])).toBeGreaterThanOrEqual(4.5);
  });

  it("grid tiles are visibly distinct from the play-area background in every theme", () => {
    const blocks = [
      css.match(/:root \{([\s\S]*?)\n\}/)?.[1] ?? "",
      ...["forge", "void", "verdant", "daylight", "blueprint", "solar", "verdant-light"].map(
        (theme) => css.match(new RegExp(`:root\\[data-theme="${theme}"\\] \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? ""
      ),
    ];
    for (const block of blocks) {
      const vars = Object.fromEntries(
        [...block.matchAll(/(--theme-[\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]])
      );
      expect(vars["--theme-tile-bg"]).toBeTruthy();
      expect(vars["--theme-tile-border"]).toBeTruthy();
      expect(vars["--theme-tile-bg"]).not.toBe(vars["--theme-bg"]);
      expect(ratio(vars["--theme-tile-bg"], vars["--theme-bg"])).toBeGreaterThanOrEqual(1.2);
      expect(ratio(vars["--theme-tile-border"], vars["--theme-tile-bg"])).toBeGreaterThanOrEqual(1.2);
    }
  });

  it("light-theme overrides actually target Verdant Light descendants", () => {
    // Regression: selector lists once read
    // `:root[data-theme="verdant-light"], :root[data-theme="daylight"] .text-white`
    // so Verdant Light got none of the descendant overrides.
    expect(css).not.toMatch(/:root\[data-theme="verdant-light"\],\s*\n/);
    expect(css).toContain(':root[data-theme="verdant-light"] .text-white');
  });

  it("contrast overrides cover slate-800 panels and white button labels", () => {
    expect(css).toContain(".text-slate-500, .text-slate-600, .text-slate-700");
    expect(css).toContain(".bg-fuchsia-500, .bg-fuchsia-600).text-white");
    expect(css).toContain(':root[data-theme="verdant-light"] :is(.text-cyan-400, .text-cyan-500)');
  });

  it("muted text meets AA on slate-800 panels in light themes", () => {
    for (const theme of ["daylight", "blueprint", "solar", "verdant-light"]) {
      const block = css.match(new RegExp(`:root\\[data-theme="${theme}"\\] \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "";
      const vars = Object.fromEntries(
        [...block.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]])
      );
      expect(ratio(vars["--theme-muted-text"], vars["--color-slate-800"]), theme).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("no text utility uses an opacity modifier (alpha text evades palette contrast checks)", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(path);
        else if (entry.name.endsWith(".tsx")) {
          const source = readFileSync(path, "utf8");
          for (const match of source.matchAll(/\btext-[a-z]+-\d+\/\d+\b/g)) {
            offenders.push(`${path}: ${match[0]}`);
          }
        }
      }
    };
    walk("src");
    expect(offenders).toEqual([]);
  });
});
