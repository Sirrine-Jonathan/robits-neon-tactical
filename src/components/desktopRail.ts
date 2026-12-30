/**
 * Desktop "Tabbed Rail" layout (Figma mock B, picked by Jonathan
 * 2026-12-30): at or above the breakpoint the square board sits
 * flush left/top/bottom and a right rail carries the title, the
 * players pinned in 1-2 rows at the top, persistent registers,
 * MENU/PROGRAM/CARDS pill tabs, and the pinned LOCK PROGRAM button. Below the breakpoint the arena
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

/** Mobile circle-button order. */
export const ARENA_PANEL_ORDER: ArenaPanelId[] = ["settings", "players", "program", "cards"];

/**
 * Desktop rail tab order: players are pinned above the registers
 * instead of living behind a tab, so the rail has three tabs.
 */
export const DESKTOP_PANEL_ORDER: ArenaPanelId[] = ["settings", "program", "cards"];

/**
 * Next tab for a tablist key press (WAI-ARIA tabs pattern):
 * ArrowRight/ArrowLeft move with wraparound, Home/End jump to the
 * ends. Returns null for keys the tablist does not handle.
 */
export function nextArenaPanel(
  current: ArenaPanelId,
  key: string,
  order: ArenaPanelId[] = DESKTOP_PANEL_ORDER,
): ArenaPanelId | null {
  const found = order.indexOf(current);
  const index = found >= 0 ? found : Math.max(0, order.indexOf("program"));
  switch (key) {
    case "ArrowRight":
      return order[(index + 1) % order.length];
    case "ArrowLeft":
      return order[(index - 1 + order.length) % order.length];
    case "Home":
      return order[0];
    case "End":
      return order[order.length - 1];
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
