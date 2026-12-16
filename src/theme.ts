// Palette-only themes. A theme recolors the existing layout by remapping
// Tailwind color tokens in index.css under [data-theme="..."] on <html>;
// no component, spacing, font, or layout changes per theme.

export type ThemeId = "neon" | "forge" | "void" | "daylight" | "blueprint" | "solar";

export interface ThemeOption {
  id: ThemeId;
  name: string;
  mode: "dark" | "light";
  description: string;
  /** Swatches shown in the picker: background, panel, primary, accent. */
  swatches: [string, string, string, string];
  /** Browser chrome color for the theme-color meta tag. */
  themeColor: string;
}

export const THEMES: ThemeOption[] = [
  {
    id: "neon",
    name: "Neon Tactical",
    mode: "dark",
    description: "The current look. Deep slate, cyan, and fuchsia.",
    swatches: ["#020617", "#0f172a", "#06b6d4", "#d946ef"],
    themeColor: "#020617",
  },
  {
    id: "forge",
    name: "Forge Ops",
    mode: "dark",
    description: "Warm charcoal and hazard amber. Industrial, no glow.",
    swatches: ["#16120d", "#211b13", "#ffb020", "#ff6b35"],
    themeColor: "#16120d",
  },
  {
    id: "void",
    name: "Void Reactor",
    mode: "dark",
    description: "Near-black green, reactor mint, gold accents.",
    swatches: ["#020605", "#071410", "#2ee6a8", "#ffd166"],
    themeColor: "#020605",
  },
  {
    id: "daylight",
    name: "Daylight Circuit",
    mode: "light",
    description: "White panels, blue and violet. Easy to read outdoors.",
    swatches: ["#eef2f7", "#ffffff", "#2563eb", "#7c3aed"],
    themeColor: "#eef2f7",
  },
  {
    id: "blueprint",
    name: "Blueprint Paper",
    mode: "light",
    description: "Graph paper, ink navy, pencil-red accents.",
    swatches: ["#f4efe2", "#fffdf4", "#1d4ed8", "#c2410c"],
    themeColor: "#f4efe2",
  },
  {
    id: "solar",
    name: "Solar Paper",
    mode: "light",
    description: "White and cream paper, terracotta, gold, sage.",
    swatches: ["#ffffff", "#fff6e8", "#c7512c", "#e9b44c"],
    themeColor: "#ffffff",
  },
];

export const DEFAULT_THEME: ThemeId = "neon";
export const THEME_STORAGE_KEY = "robits_theme";

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}

export function getStoredTheme(): ThemeId {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(stored) ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyTheme(id: ThemeId): void {
  document.documentElement.dataset.theme = id;
  const option = THEMES.find((theme) => theme.id === id);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && option) meta.setAttribute("content", option.themeColor);
}

/** Apply the stored theme. Called before first render (and mirrored by an
 * inline script in index.html so there is no flash of the wrong palette). */
export function initTheme(): ThemeId {
  const id = getStoredTheme();
  applyTheme(id);
  return id;
}

export function setTheme(id: ThemeId): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // Storage unavailable (private mode); the theme still applies now.
  }
  applyTheme(id);
}
