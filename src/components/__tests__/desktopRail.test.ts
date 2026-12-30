import { describe, expect, it } from "vitest";
import {
  DESKTOP_RAIL_MIN_RAIL_WIDTH,
  desktopBoardSize,
  isDesktopRailWidth,
  nextArenaPanel,
  DESKTOP_PANEL_ORDER,
  ARENA_PANEL_ORDER,
} from "../desktopRail";

describe("desktop tabbed rail geometry", () => {
  it("board is flush square at viewport height on a 1440x900 desktop", () => {
    expect(desktopBoardSize(1440, 900)).toBe(900);
    expect(1440 - desktopBoardSize(1440, 900)).toBeGreaterThanOrEqual(DESKTOP_RAIL_MIN_RAIL_WIDTH);
  });

  it("board shrinks before the rail drops under its minimum", () => {
    // Tall/narrow desktop window: height would squeeze the rail.
    expect(desktopBoardSize(1100, 1000)).toBe(700);
    expect(1100 - desktopBoardSize(1100, 1000)).toBe(DESKTOP_RAIL_MIN_RAIL_WIDTH);
  });

  it("short/wide window keeps a usable rail", () => {
    expect(desktopBoardSize(1100, 600)).toBe(600);
    expect(desktopBoardSize(1920, 1080)).toBe(1080);
  });

  it("breakpoint is 1100px wide", () => {
    expect(isDesktopRailWidth(1099)).toBe(false);
    expect(isDesktopRailWidth(1100)).toBe(true);
    expect(isDesktopRailWidth(390)).toBe(false);
  });
});

describe("rail tab keyboard order", () => {
  it("arrows move with wraparound, Home/End jump", () => {
    expect(DESKTOP_PANEL_ORDER).toEqual(["settings", "program", "cards"]);
    expect(ARENA_PANEL_ORDER).toEqual(["settings", "players", "program", "cards"]);
    expect(nextArenaPanel("settings", "ArrowRight")).toBe("program");
    expect(nextArenaPanel("program", "ArrowLeft")).toBe("settings");
    expect(nextArenaPanel("players", "ArrowRight")).toBe("cards");
    expect(nextArenaPanel("cards", "ArrowRight")).toBe("settings");
    expect(nextArenaPanel("settings", "ArrowLeft")).toBe("cards");
    expect(nextArenaPanel("program", "Home")).toBe("settings");
    expect(nextArenaPanel("program", "End")).toBe("cards");
    expect(nextArenaPanel("program", "Tab")).toBeNull();
    expect(nextArenaPanel("program", "Enter")).toBeNull();
  });
});
