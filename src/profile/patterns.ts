/**
 * Preset robot background patterns, generated procedurally as inline
 * SVG (no image assets to bundle or fetch). Each preset pairs a
 * distinct motif with a distinct palette so robots stay tellable
 * apart by shape, not color alone; palettes draw on the Okabe-Ito
 * colorblind-safe set against dark slate.
 */

export interface PresetPattern {
  id: string;
  label: string;
  background: string;
  foreground: string;
  accent: string;
  /** SVG inner markup for a 48x48 tile. */
  motif: string;
}

const tile = (inner: string) => inner;

export const PRESET_PATTERNS: PresetPattern[] = [
  { id: "circuit-dots", label: "Circuit dots", background: "#0f172a", foreground: "#56B4E9", accent: "#F0E442",
    motif: tile(`<circle cx="8" cy="8" r="3"/><circle cx="24" cy="8" r="3"/><circle cx="40" cy="8" r="3"/><circle cx="8" cy="24" r="3"/><circle cx="24" cy="24" r="3"/><circle cx="40" cy="24" r="3"/><circle cx="8" cy="40" r="3"/><circle cx="24" cy="40" r="3"/><circle cx="40" cy="40" r="3"/>`) },
  { id: "hazard-stripes", label: "Hazard stripes", background: "#111827", foreground: "#E69F00", accent: "#F0E442",
    motif: tile(`<path d="M-12 12 L12 -12 L24 -12 L0 12 Z"/><path d="M0 24 L24 0 L36 0 L12 24 Z"/><path d="M12 36 L36 12 L48 12 L24 36 Z"/><path d="M24 48 L48 24 L60 24 L36 48 Z"/>`) },
  { id: "checkerboard", label: "Checkerboard", background: "#f8fafc", foreground: "#0f172a", accent: "#0072B2",
    motif: tile(`<rect x="0" y="0" width="12" height="12"/><rect x="24" y="0" width="12" height="12"/><rect x="12" y="12" width="12" height="12"/><rect x="36" y="12" width="12" height="12"/><rect x="0" y="24" width="12" height="12"/><rect x="24" y="24" width="12" height="12"/><rect x="12" y="36" width="12" height="12"/><rect x="36" y="36" width="12" height="12"/>`) },
  { id: "triangles", label: "Triangles", background: "#172554", foreground: "#56B4E9", accent: "#CC79A7",
    motif: tile(`<path d="M12 4 L22 20 L2 20 Z"/><path d="M36 4 L46 20 L26 20 Z"/><path d="M12 28 L22 44 L2 44 Z"/><path d="M36 28 L46 44 L26 44 Z"/>`) },
  { id: "diamonds", label: "Diamonds", background: "#3b0764", foreground: "#CC79A7", accent: "#F0E442",
    motif: tile(`<path d="M12 2 L22 12 L12 22 L2 12 Z"/><path d="M36 2 L46 12 L36 22 L26 12 Z"/><path d="M12 26 L22 36 L12 46 L2 36 Z"/><path d="M36 26 L46 36 L36 46 L26 36 Z"/>`) },
  { id: "hexagons", label: "Hexagons", background: "#052e16", foreground: "#009E73", accent: "#F0E442",
    motif: tile(`<path d="M12 2 L21 7 L21 17 L12 22 L3 17 L3 7 Z"/><path d="M36 2 L45 7 L45 17 L36 22 L27 17 L27 7 Z"/><path d="M12 26 L21 31 L21 41 L12 46 L3 41 L3 31 Z"/><path d="M36 26 L45 31 L45 41 L36 46 L27 41 L27 31 Z"/>`) },
  { id: "waves", label: "Waves", background: "#082f49", foreground: "#56B4E9", accent: "#009E73",
    motif: tile(`<path d="M0 10 Q12 0 24 10 T48 10 L48 16 Q36 6 24 16 T0 16 Z"/><path d="M0 26 Q12 16 24 26 T48 26 L48 32 Q36 22 24 32 T0 32 Z"/><path d="M0 42 Q12 32 24 42 T48 42 L48 48 Q36 38 24 48 T0 48 Z"/>`) },
  { id: "crosses", label: "Crosses", background: "#450a0a", foreground: "#D55E00", accent: "#F0E442",
    motif: tile(`<path d="M9 3 h6 v6 h6 v6 h-6 v6 h-6 v-6 h-6 v-6 h6 Z"/><path d="M33 3 h6 v6 h6 v6 h-6 v6 h-6 v-6 h-6 v-6 h6 Z"/><path d="M9 27 h6 v6 h6 v6 h-6 v6 h-6 v-6 h-6 v-6 h6 Z"/><path d="M33 27 h6 v6 h6 v6 h-6 v6 h-6 v-6 h-6 v-6 h6 Z"/>`) },
  { id: "rings", label: "Rings", background: "#111827", foreground: "#F0E442", accent: "#56B4E9",
    motif: tile(`<circle cx="12" cy="12" r="8" fill="none" stroke-width="4"/><circle cx="36" cy="12" r="8" fill="none" stroke-width="4"/><circle cx="12" cy="36" r="8" fill="none" stroke-width="4"/><circle cx="36" cy="36" r="8" fill="none" stroke-width="4"/>`) },
  { id: "stars", label: "Stars", background: "#1e1b4b", foreground: "#F0E442", accent: "#CC79A7",
    motif: tile(`<path d="M12 2 l3 7 7 1 -5 5 1 7 -6-3 -6 3 1-7 -5-5 7-1 Z"/><path d="M36 26 l3 7 7 1 -5 5 1 7 -6-3 -6 3 1-7 -5-5 7-1 Z"/><path d="M36 2 l2 5 5 1 -4 3 1 5 -4-2 -4 2 1-5 -4-3 5-1 Z"/><path d="M12 26 l2 5 5 1 -4 3 1 5 -4-2 -4 2 1-5 -4-3 5-1 Z"/>`) },
  { id: "zigzag", label: "Zigzag", background: "#0f172a", foreground: "#009E73", accent: "#E69F00",
    motif: tile(`<path d="M0 8 L12 0 L24 8 L36 0 L48 8 L48 14 L36 6 L24 14 L12 6 L0 14 Z"/><path d="M0 24 L12 16 L24 24 L36 16 L48 24 L48 30 L36 22 L24 30 L12 22 L0 30 Z"/><path d="M0 40 L12 32 L24 40 L36 32 L48 40 L48 46 L36 38 L24 46 L12 38 L0 46 Z"/>`) },
  { id: "grid", label: "Grid", background: "#020617", foreground: "#0072B2", accent: "#56B4E9",
    motif: tile(`<path d="M0 0 h48 v4 h-48 Z M0 16 h48 v4 h-48 Z M0 32 h48 v4 h-48 Z M0 0 h4 v48 h-4 Z M16 0 h4 v48 h-4 Z M32 0 h4 v48 h-4 Z"/>`) },
  { id: "bolts", label: "Lightning bolts", background: "#292524", foreground: "#F0E442", accent: "#D55E00",
    motif: tile(`<path d="M16 0 L6 20 h7 L8 36 L24 14 h-8 L22 0 Z"/><path d="M40 12 L30 32 h7 L32 48 L48 26 h-8 L46 12 Z"/>`) },
  { id: "gears", label: "Gears", background: "#1c1917", foreground: "#E69F00", accent: "#56B4E9",
    motif: tile(`<path d="M12 0 h5 v5 l4-2 3 4 -4 3 2 4 -4 3 -3-4 -4 2 -3-4 4-3 -2-4 4-3 Z" transform="translate(-3 2)"/><circle cx="12" cy="12" r="4" fill="#1c1917"/><path d="M36 24 h5 v5 l4-2 3 4 -4 3 2 4 -4 3 -3-4 -4 2 -3-4 4-3 -2-4 4-3 Z" transform="translate(-3 2)"/><circle cx="36" cy="36" r="4" fill="#1c1917"/>`) },
  { id: "arrows", label: "Arrows", background: "#082f49", foreground: "#009E73", accent: "#F0E442",
    motif: tile(`<path d="M4 6 h14 v-4 l10 10 -10 10 v-4 h-14 Z"/><path d="M20 30 h14 v-4 l10 10 -10 10 v-4 h-14 Z"/>`) },
  { id: "scales", label: "Scales", background: "#052e16", foreground: "#009E73", accent: "#56B4E9",
    motif: tile(`<path d="M0 16 a12 12 0 0 1 24 0 a12 12 0 0 1 24 0 l0 6 a12 12 0 0 1 -24 0 a12 12 0 0 1 -24 0 Z"/><path d="M0 40 a12 12 0 0 1 24 0 a12 12 0 0 1 24 0 l0 6 a12 12 0 0 1 -24 0 a12 12 0 0 1 -24 0 Z"/>`) },
  { id: "confetti", label: "Confetti", background: "#111827", foreground: "#CC79A7", accent: "#56B4E9",
    motif: tile(`<rect x="4" y="6" width="10" height="4" transform="rotate(30 9 8)"/><rect x="28" y="4" width="10" height="4" transform="rotate(-20 33 6)"/><rect x="10" y="26" width="10" height="4" transform="rotate(-35 15 28)"/><rect x="32" y="30" width="10" height="4" transform="rotate(25 37 32)"/><circle cx="40" cy="18" r="3"/><circle cx="8" cy="42" r="3"/>`) },
  { id: "target", label: "Target rings", background: "#450a0a", foreground: "#f8fafc", accent: "#D55E00",
    motif: tile(`<circle cx="24" cy="24" r="20"/><circle cx="24" cy="24" r="13" fill="#450a0a"/><circle cx="24" cy="24" r="6"/>`) },
  { id: "circuit-lines", label: "Circuit lines", background: "#020617", foreground: "#009E73", accent: "#F0E442",
    motif: tile(`<path d="M4 4 h20 v16 h20" fill="none" stroke-width="3"/><path d="M44 44 h-20 v-16 h-20" fill="none" stroke-width="3"/><circle cx="4" cy="4" r="4"/><circle cx="44" cy="44" r="4"/>`) },
  { id: "moons", label: "Moons", background: "#111827", foreground: "#F0E442", accent: "#56B4E9",
    motif: tile(`<path d="M30 4 a10 10 0 1 0 8 16 a12 12 0 1 1 -8-16 Z"/><path d="M14 28 a8 8 0 1 0 6 13 a10 10 0 1 1 -6-13 Z"/>`) },
  { id: "sunburst", label: "Sunburst", background: "#451a03", foreground: "#E69F00", accent: "#D55E00",
    motif: tile(`<path d="M24 24 L24 0 L32 0 Z"/><path d="M24 24 L48 12 L48 20 Z"/><path d="M24 24 L40 48 L32 48 Z"/><path d="M24 24 L0 36 L0 28 Z"/><path d="M24 24 L8 0 L16 0 Z"/><path d="M24 24 L48 36 L48 44 Z"/>`) },
];

const byId = new Map(PRESET_PATTERNS.map((p) => [p.id, p]));

export const isPresetPatternId = (id: unknown): id is string =>
  typeof id === "string" && byId.has(id);

export const getPresetPattern = (id: string | null | undefined) =>
  id ? byId.get(id) ?? null : null;

export interface PatternStyle {
  /** Slider value -50..50; 0 is the default scale. */
  patternScale?: number | null;
  patternBg?: string | null;
  patternFg?: string | null;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
export const validPatternColor = (c: unknown): c is string =>
  typeof c === "string" && HEX.test(c);
export const clampPatternScale = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.max(-50, Math.min(50, Math.round(n))) : 0;
};

/** Inline SVG data URI for a preset, with optional custom colors. */
export function presetPatternSvgUrl(
  id: string,
  colors?: { background?: string | null; foreground?: string | null }
): string | null {
  const p = getPresetPattern(id);
  if (!p) return null;
  const background = validPatternColor(colors?.background) ? colors!.background! : p.background;
  const foreground = validPatternColor(colors?.foreground) ? colors!.foreground! : p.foreground;
  // Some motifs hardcode the background for cut-outs; recolor those too.
  const motif = p.motif.split(p.background).join(background);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">` +
    `<rect width="48" height="48" fill="${background}"/>` +
    `<g fill="${foreground}" stroke="${foreground}">${motif}</g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export interface RobotBackgroundSource extends PatternStyle {
  patternPreset?: string | null;
  avatarUrl?: string | null;
}

export type RobotBackground =
  | { kind: "preset"; presetId: string; label: string }
  | { kind: "avatar-image"; url: string }
  | { kind: "solid" };

/**
 * Fallback chain for a robot's background: chosen preset pattern,
 * then the profile image, then solid background color.
 */
export function resolveRobotBackground(
  source: RobotBackgroundSource | null | undefined
): RobotBackground {
  const preset = getPresetPattern(source?.patternPreset);
  if (preset) return { kind: "preset", presetId: preset.id, label: preset.label };
  if (source?.avatarUrl) return { kind: "avatar-image", url: source.avatarUrl };
  return { kind: "solid" };
}

/** CSS background style for a resolved robot background (solid: none). */
export function robotBackgroundStyle(
  source: RobotBackgroundSource | null | undefined
): { backgroundImage: string; backgroundSize: string; backgroundPosition: string; backgroundRepeat: string } | undefined {
  const bg = resolveRobotBackground(source);
  if (bg.kind === "preset") {
    const url = presetPatternSvgUrl(bg.presetId, {
      background: source?.patternBg,
      foreground: source?.patternFg,
    });
    // Default (scale 0) fits the whole 48px tile to the element.
    // Slider up zooms in (elements bigger, cropped), down zooms
    // out (tile repeats, more of the pattern shows).
    const scale = clampPatternScale(source?.patternScale);
    const size = Math.round(100 * Math.pow(2, scale / 50));
    if (url) return { backgroundImage: `url("${url}")`, backgroundSize: `${size}% ${size}%`, backgroundPosition: "center", backgroundRepeat: "repeat" };
  }
  if (bg.kind === "avatar-image") {
    return { backgroundImage: `url("${bg.url}")`, backgroundSize: "cover", backgroundPosition: "center", backgroundRepeat: "no-repeat" };
  }
  return undefined;
}
