import { GAME_DEFAULTS } from "../../../src/game/defaults";

/**
 * Per-game turn deadline. Stored in game settings as
 * turnDeadlineHours (host-configurable at creation, default from
 * GAME_DEFAULTS). Games created before this setting existed fall
 * back to the default, matching the old hardcoded 24h behavior.
 *
 * On expiry the turn resolves with auto-STAY for players who never
 * locked in (executeMultiplayerTurn gives missing players no
 * commands, which the engine treats as staying put). Resolution is
 * lazy: get-game-state / submit-moves / list-games reads trigger it,
 * plus the hourly check-turn-timeouts job sends the reminder. A
 * player returning after the deadline sees the resolved turn.
 */
export function turnDeadlineHours(settings: any): number {
  const hours = Number(settings?.turnDeadlineHours);
  return Number.isFinite(hours) && hours > 0 ? hours : GAME_DEFAULTS.turnDeadlineHours;
}

export function turnDeadlineAt(game: { settings: string; lastTurnAt: any }): Date {
  let settings: any = {};
  try { settings = JSON.parse(game.settings || "{}"); } catch { /* default */ }
  // No turn has started yet (null lastTurnAt): deadline is not running.
  if (!game.lastTurnAt) return new Date(Date.now() + turnDeadlineHours(settings) * 3600_000);
  return new Date(new Date(game.lastTurnAt).getTime() + turnDeadlineHours(settings) * 3600_000);
}

export function isPastTurnDeadline(game: { settings: string; lastTurnAt: any }, now = new Date()): boolean {
  return now.getTime() > turnDeadlineAt(game).getTime();
}

/** Reminder window: last 3 hours, or last quarter for short deadlines. */
export function inReminderWindow(game: { settings: string; lastTurnAt: any }, now = new Date()): boolean {
  const deadline = turnDeadlineAt(game).getTime();
  let settings: any = {};
  try { settings = JSON.parse(game.settings || "{}"); } catch { /* default */ }
  // At least ~65min wide so the hourly reminder cron cannot skip it
  // (a 15min window for 1h games was almost always missed).
  const windowMs = Math.max(65 * 60_000, Math.min(3 * 3600_000, turnDeadlineHours(settings) * 3600_000 * 0.25));
  return now.getTime() >= deadline - windowMs && now.getTime() < deadline;
}

export const ALLOWED_TURN_DEADLINE_HOURS = [1, 6, 12, 24, 48, 72, 168];
