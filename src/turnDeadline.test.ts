import { describe, it, expect } from "vitest";
import { turnDeadlineAt, isPastTurnDeadline, inReminderWindow } from "../netlify/functions/utils/turnDeadline";

const game = (hours?: number) => ({
  settings: JSON.stringify(hours ? { turnDeadlineHours: hours } : {}),
  lastTurnAt: new Date("2026-12-14T00:00:00Z"),
});

describe("turn deadline", () => {
  it("defaults to 24h for legacy games", () => {
    expect(turnDeadlineAt(game()).toISOString()).toBe("2026-12-15T00:00:00.000Z");
  });
  it("honors per-game hours", () => {
    expect(turnDeadlineAt(game(6)).toISOString()).toBe("2026-12-14T06:00:00.000Z");
    expect(isPastTurnDeadline(game(6), new Date("2026-12-14T06:00:01Z"))).toBe(true);
    expect(isPastTurnDeadline(game(6), new Date("2026-12-14T05:00:00Z"))).toBe(false);
  });
  it("reminder window is last 3h (or last quarter when short)", () => {
    expect(inReminderWindow(game(24), new Date("2026-12-14T22:00:00Z"))).toBe(true);
    expect(inReminderWindow(game(24), new Date("2026-12-14T20:00:00Z"))).toBe(false);
    expect(inReminderWindow(game(1), new Date("2026-12-14T00:50:00Z"))).toBe(true);
    // 1h games: window is floored at ~65min so the hourly cron sees it.
    expect(inReminderWindow(game(1), new Date("2026-12-14T00:30:00Z"))).toBe(true);
  });
});
