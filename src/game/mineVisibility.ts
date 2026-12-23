import type { BattleState, Mine } from "../types";

/**
 * Hidden-mine visibility rules, shared by the client, the Netlify
 * functions, bots, and playback so no surface can leak a mine.
 *
 * - A placer always sees their own mines (the placer marker).
 * - Live execution shows the placement moment to everyone: the
 *   snapshot in which a mine is placed carries that mine and its
 *   tile. Every later snapshot hides it from non-placers again.
 * - Playback/history never shows another robit's mine or where it
 *   was placed; the placement event is narrated without a tile.
 * - An explosion (or shield block) reveals the tile to everyone.
 * - Spectators are non-placers for every mine.
 */

export type ExecutionLogMode = "live" | "playback";

const samePos = (a: any, b: any) => a && b && a.x === b.x && a.y === b.y;

/** Mines a viewer may see outside the placement moment: their own. */
export function visibleMines(
  mines: Mine[] | undefined | null,
  viewerId: string | null | undefined
): Mine[] {
  if (!viewerId) return [];
  return (mines ?? [])
    .filter((m) => m.ownerId === viewerId)
    .map((m) => ({ ...m, pos: { ...m.pos } }));
}

/** Copy of a battle state safe to hand to one viewer. */
export function battleForViewer<T extends BattleState>(
  battle: T,
  viewerId: string | null | undefined
): T {
  return { ...battle, mines: visibleMines(battle.mines, viewerId) };
}

const isPlacement = (snap: any) =>
  snap?.effect?.kind === "MINE" &&
  (snap.effect.mineAction === "placed" ||
    (snap.commandType === "MINE" && /placed a mine/.test(snap.reason ?? "")));

const isFailedPlacement = (snap: any) =>
  snap?.effect?.kind === "MINE" &&
  (snap.effect.mineAction === "failed" ||
    /could not place a mine/.test(snap.reason ?? ""));

const isExplosion = (snap: any) =>
  snap?.effect?.kind === "MINE" &&
  (snap.effect.mineAction === "exploded" ||
    snap.effect.mineAction === "blocked" ||
    /triggered a (hidden )?mine|shield blocked a (hidden )?mine/.test(
      snap.reason ?? ""
    ));

function placerName(snap: any): string {
  const robot = (snap.robots ?? []).find(
    (r: any) => String(r.id) === String(snap.effect?.robotId ?? snap.activePlayerId)
  );
  if (robot?.name) return robot.name;
  const match = /^(.+?) (?:placed|could not place) a mine/.exec(snap.reason ?? "");
  return match?.[1] ?? "A robit";
}

/**
 * Filter one execution log for one viewer. `live` is the log of
 * the turn that just executed (placement moment shown); `playback`
 * is history/replay/spectator viewing (placement tile hidden).
 * Explosion tiles stay revealed in both modes.
 */
export function executionLogForViewer(
  log: any[] | null | undefined,
  viewerId: string | null | undefined,
  mode: ExecutionLogMode
): any[] {
  if (!Array.isArray(log)) return [];
  return log.map((snap) => {
    if (!snap || typeof snap !== "object") return snap;
    const own = visibleMines(snap.mines, viewerId);
    const ownerId = snap.effect?.robotId ?? snap.activePlayerId;
    const isOwnEvent = !!viewerId && String(ownerId) === String(viewerId);

    if (isPlacement(snap) && !isOwnEvent) {
      if (mode === "live") {
        // The placement moment is shown, then the mine vanishes
        // from every later snapshot for non-placers.
        const placed = (snap.mines ?? []).find(
          (m: any) =>
            String(m.ownerId) === String(ownerId) &&
            samePos(m.pos, snap.effect?.from)
        );
        return {
          ...snap,
          mines: placed
            ? [...own, { ...placed, pos: { ...placed.pos } }]
            : own,
        };
      }
      return {
        ...snap,
        mines: own,
        reason: `${placerName(snap)} placed a hidden mine`,
        effect: { ...snap.effect, from: undefined, tiles: [] },
      };
    }

    if (isFailedPlacement(snap) && !isOwnEvent && mode === "playback") {
      return {
        ...snap,
        mines: own,
        reason: `${placerName(snap)} could not place a mine`,
        effect: { ...snap.effect, from: undefined, tiles: [] },
      };
    }

    // Explosions keep their revealed tile/effect; every other
    // snapshot (including INITIAL) carries only the viewer's mines.
    void isExplosion;
    return { ...snap, mines: own };
  });
}

/** Filter a whole match history (turn -> execution log) for a viewer. */
export function historyForViewer(
  history: any[] | null | undefined,
  viewerId: string | null | undefined
): any[] {
  if (!Array.isArray(history)) return [];
  return history.map((turn) => ({
    ...turn,
    executionLog: executionLogForViewer(turn?.executionLog, viewerId, "playback"),
  }));
}
