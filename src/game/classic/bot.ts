// Classic bot programming.
//
// Secret-blind by construction: the bot only ever receives the
// public board state, its own robot, and its own hand. There is no
// parameter through which another player's hand or program could
// reach it, and the unit tests pin that shape.
//
// Planning is a beam search over register choices, simulating the
// bot alone on the factory floor (walls, pits, conveyors, pushers,
// gears, board lasers) and scoring progress toward its next
// checkpoint. Other robots are treated as unknown, which is exactly
// the information a human programmer has.

import { Direction, Position } from "../../types";
import {
  ClassicCard,
  ClassicRobot,
  ClassicState,
  REGISTERS,
  samePos,
  tileAt,
} from "./engine";

export interface ClassicBotView {
  /** Public state: course, positions, damage, checkpoints. */
  state: ClassicState;
  robotId: string;
  hand: ClassicCard[];
}

interface SimRobot {
  pos: Position;
  facing: Direction;
  damage: number;
  nextCheckpoint: number;
  destroyed: boolean;
}

const DIRS: Position[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

function checkpointPos(state: ClassicState, n: number): Position | null {
  const tile = state.course.tiles.find(
    (t) => t.kind === "checkpoint" && t.checkpoint === n
  );
  return tile ? tile.pos : null;
}

function simulateRegister(
  state: ClassicState,
  sim: SimRobot,
  card: ClassicCard | null,
  register: number
): SimRobot {
  const course = state.course;
  const out: SimRobot = { ...sim, pos: { ...sim.pos } };
  if (out.destroyed) return out;
  const blocked = (p: Position) => {
    const t = tileAt(course, p);
    return t?.kind === "wall" || t?.kind === "laser";
  };
  const step = (dir: Direction) => {
    const d = DIRS[dir];
    const dest = { x: out.pos.x + d.x, y: out.pos.y + d.y };
    if (dest.x < 0 || dest.y < 0 || dest.x >= course.gridSize || dest.y >= course.gridSize) {
      out.destroyed = true;
      out.pos = dest;
      return;
    }
    if (blocked(dest)) return;
    out.pos = dest;
    if (tileAt(course, dest)?.kind === "pit") out.destroyed = true;
  };
  if (card) {
    switch (card.kind) {
      case "TURN_LEFT": out.facing = ((out.facing + 3) % 4) as Direction; break;
      case "TURN_RIGHT": out.facing = ((out.facing + 1) % 4) as Direction; break;
      case "U_TURN": out.facing = ((out.facing + 2) % 4) as Direction; break;
      case "BACK_UP": step(((out.facing + 2) % 4) as Direction); break;
      default: {
        const n = card.kind === "MOVE_1" ? 1 : card.kind === "MOVE_2" ? 2 : 3;
        for (let i = 0; i < n && !out.destroyed; i++) step(out.facing);
      }
    }
  }
  // Board phase, solo approximation in the real order.
  const convey = (expressOnly: boolean) => {
    if (out.destroyed) return;
    const tile = tileAt(course, out.pos);
    if (!tile) return;
    if (expressOnly ? tile.kind === "express" : tile.kind === "conveyor" || tile.kind === "express") {
      step(tile.dir ?? Direction.NORTH);
    }
  };
  convey(true);
  convey(false);
  if (!out.destroyed) {
    const tile = tileAt(course, out.pos);
    if (tile?.kind === "pusher" && tile.registers?.includes(register)) {
      step(tile.dir ?? Direction.NORTH);
    }
  }
  if (!out.destroyed) {
    const tile = tileAt(course, out.pos);
    if (tile?.kind === "gear_cw") out.facing = ((out.facing + 1) % 4) as Direction;
    if (tile?.kind === "gear_ccw") out.facing = ((out.facing + 3) % 4) as Direction;
  }
  if (!out.destroyed) {
    // Board lasers only; robot lasers depend on secret programs.
    for (const tile of course.tiles) {
      if (tile.kind !== "laser") continue;
      const d = DIRS[tile.dir ?? Direction.NORTH];
      let cursor = { x: tile.pos.x + d.x, y: tile.pos.y + d.y };
      while (cursor.x >= 0 && cursor.y >= 0 && cursor.x < course.gridSize && cursor.y < course.gridSize) {
        if (blocked(cursor)) break;
        if (samePos(cursor, out.pos)) { out.damage += 1; break; }
        cursor = { x: cursor.x + d.x, y: cursor.y + d.y };
      }
    }
    if (out.damage >= 10) out.destroyed = true;
  }
  if (!out.destroyed) {
    const tile = tileAt(course, out.pos);
    if (tile?.kind === "checkpoint" && tile.checkpoint === out.nextCheckpoint) {
      out.nextCheckpoint += 1;
    }
    if (tile?.kind === "repair" && out.damage > 0) out.damage -= 1;
  }
  return out;
}

function score(state: ClassicState, sim: SimRobot): number {
  if (sim.destroyed) return -10000;
  let value = sim.nextCheckpoint * 1000 - sim.damage * 25;
  const target = checkpointPos(state, sim.nextCheckpoint);
  if (target) {
    const dist = Math.abs(sim.pos.x - target.x) + Math.abs(sim.pos.y - target.y);
    value -= dist * 10;
    // Small bonus for facing the target, so turns get valued.
    const dx = Math.sign(target.x - sim.pos.x);
    const dy = Math.sign(target.y - sim.pos.y);
    const facingDelta = DIRS[sim.facing];
    if (facingDelta.x === dx && dx !== 0) value += 3;
    if (facingDelta.y === dy && dy !== 0) value += 3;
  }
  return value;
}

interface BeamNode {
  sim: SimRobot;
  program: (ClassicCard | null)[];
  remaining: ClassicCard[];
  value: number;
}

/** Choose a full five-register program from the bot's own hand. */
export function chooseClassicProgram(view: ClassicBotView): (ClassicCard | null)[] {
  const robot: ClassicRobot | undefined = view.state.robots.find(
    (r) => r.id === view.robotId
  );
  if (!robot || robot.eliminated || robot.powerDown) {
    return Array(REGISTERS).fill(null);
  }
  const start: SimRobot = {
    pos: { ...robot.pos },
    facing: robot.facing,
    damage: robot.damage,
    nextCheckpoint: robot.nextCheckpoint,
    destroyed: false,
  };
  let beam: BeamNode[] = [
    { sim: start, program: [], remaining: [...view.hand], value: score(view.state, start) },
  ];
  for (let register = 1; register <= REGISTERS; register++) {
    const locked = robot.locked[register - 1];
    const next: BeamNode[] = [];
    for (const node of beam) {
      const options: (ClassicCard | null)[] = locked
        ? [locked]
        : node.remaining.length
          ? node.remaining
          : [null];
      for (const card of options) {
        const sim = simulateRegister(view.state, node.sim, card, register);
        next.push({
          sim,
          program: [...node.program, card],
          remaining: card && !locked
            ? node.remaining.filter((c) => c.id !== card.id)
            : node.remaining,
          value: score(view.state, sim),
        });
      }
    }
    next.sort((a, b) => b.value - a.value);
    // Keep diversity: dedupe identical end positions/facings.
    const seen = new Set<string>();
    beam = [];
    for (const node of next) {
      const key = `${node.sim.pos.x},${node.sim.pos.y},${node.sim.facing},${node.sim.nextCheckpoint},${node.sim.destroyed}`;
      if (seen.has(key)) continue;
      seen.add(key);
      beam.push(node);
      if (beam.length >= 120) break;
    }
  }
  return beam[0]?.program ?? Array(REGISTERS).fill(null);
}
