import type { Position } from "../types";

/**
 * Tiles involved in the move a playback snapshot represents:
 * where each moved robot/bullet came from and landed, effect
 * tiles, and the active robot's tile for rotations/stays.
 * Accumulating these across snapshots of one command shows the
 * whole path (conveyor/oil chains span more than two tiles).
 */
export function activeTilesForSnapshot(prev: any, snap: any): Position[] {
  if (!snap) return [];
  const tiles: Position[] = [];
  const add = (pos: any) => {
    if (!pos || typeof pos.x !== "number" || typeof pos.y !== "number") return;
    if (!tiles.some((t) => t.x === pos.x && t.y === pos.y)) tiles.push({ x: pos.x, y: pos.y });
  };
  const prevRobots = new Map<any, any>((prev?.robots ?? []).map((r: any) => [String(r.id), r]));
  for (const robot of snap.robots ?? []) {
    const before = prevRobots.get(String(robot.id));
    if (before && (before.position.x !== robot.position.x || before.position.y !== robot.position.y)) {
      add(before.position);
      add(robot.position);
    }
  }
  const prevBullets = new Map<any, any>((prev?.bullets ?? []).map((b: any) => [String(b.id), b]));
  for (const bullet of snap.bullets ?? []) {
    const before = prevBullets.get(String(bullet.id));
    if (before && (before.pos.x !== bullet.pos.x || before.pos.y !== bullet.pos.y)) {
      add(before.pos);
      add(bullet.pos);
    }
  }
  if (snap.effect) {
    add(snap.effect.from);
    add(snap.effect.to);
    for (const tile of snap.effect.tiles ?? []) add(tile);
  }
  if (!tiles.length && snap.activePlayerId && snap.commandType && snap.commandType !== "INITIAL") {
    const active = (snap.robots ?? []).find((r: any) => String(r.id) === String(snap.activePlayerId));
    if (active) add(active.position);
  }
  return tiles;
}

/** Accumulate active tiles across one command's snapshots. */
export function accumulateActiveTiles(
  snapshots: any[],
  upToIndex: number
): Position[] {
  const snap = snapshots[upToIndex];
  if (!snap) return [];
  let start = upToIndex;
  while (
    start > 0 &&
    snapshots[start - 1]?.commandIndex === snap.commandIndex &&
    snapshots[start - 1]?.activePlayerId === snap.activePlayerId &&
    snap.commandIndex !== undefined
  ) {
    start -= 1;
  }
  const tiles: Position[] = [];
  for (let i = start; i <= upToIndex; i++) {
    for (const tile of activeTilesForSnapshot(i > 0 ? snapshots[i - 1] : null, snapshots[i])) {
      if (!tiles.some((t) => t.x === tile.x && t.y === tile.y)) tiles.push(tile);
    }
  }
  return tiles;
}
