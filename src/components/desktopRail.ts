/**
 * Desktop "Tabbed Rail" layout (Figma mock B, picked by Jonathan
 * 2026-12-30): at or above the breakpoint the square board sits
 * flush left/top/bottom and a right rail carries the title, the
 * persistent registers, MENU/PLAYERS/PROGRAM/CARDS pill tabs, and
 * the pinned LOCK PROGRAM button. Below the breakpoint the arena
 * renders exactly the mobile layout (floating registers, circle
 * buttons, lower sheets).
 */
export const DESKTOP_RAIL_MIN_WIDTH = 1100;
/** The rail never squeezes below this; the board gives up width first. */
export const DESKTOP_RAIL_MIN_RAIL_WIDTH = 400;

export const DESKTOP_RAIL_QUERY = `(min-width: ${DESKTOP_RAIL_MIN_WIDTH}px)`;

/**
 * Square board edge for a viewport: the full height, unless that
 * would squeeze the rail under its minimum width (short/wide or
 * tall/narrow desktop windows), in which case the board shrinks
 * and the rail keeps its minimum.
 */
export function desktopBoardSize(viewportWidth: number, viewportHeight: number): number {
  return Math.max(0, Math.min(viewportHeight, viewportWidth - DESKTOP_RAIL_MIN_RAIL_WIDTH));
}

export function isDesktopRailWidth(viewportWidth: number): boolean {
  return viewportWidth >= DESKTOP_RAIL_MIN_WIDTH;
}

export type ArenaPanelId = "settings" | "players" | "program" | "cards";

/** Tab order in the rail, matching the mobile circle-button order. */
export const ARENA_PANEL_ORDER: ArenaPanelId[] = ["settings", "players", "program", "cards"];

/**
 * Next tab for a tablist key press (WAI-ARIA tabs pattern):
 * ArrowRight/ArrowLeft move with wraparound, Home/End jump to the
 * ends. Returns null for keys the tablist does not handle.
 */
export function nextArenaPanel(current: ArenaPanelId, key: string): ArenaPanelId | null {
  const index = ARENA_PANEL_ORDER.indexOf(current);
  switch (key) {
    case "ArrowRight":
      return ARENA_PANEL_ORDER[(index + 1) % ARENA_PANEL_ORDER.length];
    case "ArrowLeft":
      return ARENA_PANEL_ORDER[(index - 1 + ARENA_PANEL_ORDER.length) % ARENA_PANEL_ORDER.length];
    case "Home":
      return ARENA_PANEL_ORDER[0];
    case "End":
      return ARENA_PANEL_ORDER[ARENA_PANEL_ORDER.length - 1];
    default:
      return null;
  }
}

/** True when the desktop rail layout applies right now. */
export function desktopRailMatches(): boolean {
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(DESKTOP_RAIL_QUERY).matches
      : false;
  } catch {
    return false;
  }
}
