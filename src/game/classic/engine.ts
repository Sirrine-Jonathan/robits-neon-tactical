// Classic mode engine: a programmed-movement robot race.
//
// Original implementation of classic programmed-robot racing
// mechanics: secretly program five registers from a dealt hand,
// execute register by register in card-priority order, then the
// factory floor acts (conveyors, pushers, gears, lasers), and
// checkpoints register at the end of each register. Course, copy,
// and code are original to Robits.
//
// This module is pure and deterministic given an injected RNG, so
// the UI, bots, and unit tests all run the exact same rules.

import { Direction, Position } from "../../types";

export type ClassicCardKind =
  | "MOVE_1"
  | "MOVE_2"
  | "MOVE_3"
  | "BACK_UP"
  | "TURN_LEFT"
  | "TURN_RIGHT"
  | "U_TURN";

export interface ClassicCard {
  id: string;
  kind: ClassicCardKind;
  /** Higher priority executes first within a register. */
  priority: number;
}

export const CARD_LABELS: Record<ClassicCardKind, string> = {
  MOVE_1: "Move 1",
  MOVE_2: "Move 2",
  MOVE_3: "Move 3",
  BACK_UP: "Back Up",
  TURN_LEFT: "Turn Left",
  TURN_RIGHT: "Turn Right",
  U_TURN: "U-Turn",
};

export type ClassicTileKind =
  | "floor"
  | "wall"
  | "pit"
  | "conveyor"
  | "express"
  | "gear_cw"
  | "gear_ccw"
  | "pusher"
  | "laser"
  | "repair"
  | "checkpoint";

export interface ClassicTile {
  kind: ClassicTileKind;
  pos: Position;
  /** Conveyor, pusher, and laser direction. */
  dir?: Direction;
  /** Pusher: registers (1-5) on which it fires. */
  registers?: number[];
  /** Checkpoint number, 1-based, touched in order. */
  checkpoint?: number;
}

export interface ClassicCourse {
  name: string;
  gridSize: number;
  tiles: ClassicTile[];
  starts: { pos: Position; facing: Direction }[];
  checkpointCount: number;
}

export interface ClassicRobot {
  id: string;
  name: string;
  isBot: boolean;
  color: string;
  pos: Position;
  facing: Direction;
  damage: number;
  lives: number;
  /** Next checkpoint number this robot must register. */
  nextCheckpoint: number;
  /** Respawn point: last checkpoint or repair tile registered. */
  archive: Position;
  archiveFacing: Direction;
  /** Cards locked into registers by damage (index 0-4), or null. */
  locked: (ClassicCard | null)[];
  /** Last submitted program, source of newly locked cards. */
  lastProgram: (ClassicCard | null)[];
  /** Destroyed this round; respawns at the next round start. */
  destroyed: boolean;
  /** Out of lives; takes no further part. */
  eliminated: boolean;
  /** Declared power down for the coming round. */
  powerDown: boolean;
}

export interface ClassicState {
  course: ClassicCourse;
  robots: ClassicRobot[];
  round: number;
  winnerId: string | null;
}

export interface ClassicStep {
  /** Human-readable narration of what just happened. */
  narration: string;
  /** Robot snapshot after this step, for playback. */
  robots: ClassicRobot[];
  register: number | null;
}

export const REGISTERS = 5;
export const MAX_DAMAGE = 10;
export const STARTING_LIVES = 3;
export const RESPAWN_DAMAGE = 2;

const DIRS: Position[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];
export const DIR_NAMES = ["North", "East", "South", "West"];

export const tileKey = (p: Position) => `${p.x},${p.y}`;
export const samePos = (a: Position, b: Position) => a.x === b.x && a.y === b.y;
export const cloneRobot = (r: ClassicRobot): ClassicRobot =>
  JSON.parse(JSON.stringify(r)) as ClassicRobot;

/**
 * The one shipped course: "Foundry Loop", an original 12 by 12
 * factory floor. Start along the south edge, checkpoint 1 west,
 * checkpoint 2 east, checkpoint 3 northwest, so the race crosses
 * the conveyors and laser lines instead of running one straight.
 */
export function foundryLoopCourse(): ClassicCourse {
  const tiles: ClassicTile[] = [];
  const add = (kind: ClassicTileKind, x: number, y: number, extra: Partial<ClassicTile> = {}) =>
    tiles.push({ kind, pos: { x, y }, ...extra });
  // Walls: staggered blocks that break up straight lines.
  for (const [x, y] of [
    [4, 9], [7, 9], [2, 6], [5, 7], [8, 6], [10, 4], [4, 3], [7, 2], [1, 9], [10, 9],
  ]) add("wall", x, y);
  // Pits.
  for (const [x, y] of [[6, 10], [3, 5], [9, 7], [6, 1]]) add("pit", x, y);
  // Express conveyor: northbound spine, two tiles per register.
  for (const y of [10, 9, 8, 7]) add("express", 6, y, { dir: Direction.NORTH });
  // Normal conveyor: eastbound belt across the middle.
  for (const x of [4, 5, 6, 7, 8]) add("conveyor", x, 5, { dir: Direction.EAST });
  // Normal conveyor: westbound return near the top.
  for (const x of [3, 4, 5]) add("conveyor", x, 1, { dir: Direction.WEST });
  // Gears.
  add("gear_cw", 9, 10);
  add("gear_ccw", 2, 10);
  add("gear_cw", 10, 2);
  add("gear_ccw", 1, 3);
  // Pushers fire on their numbered registers only.
  add("pusher", 8, 8, { dir: Direction.WEST, registers: [2, 4] });
  add("pusher", 3, 8, { dir: Direction.EAST, registers: [1, 3, 5] });
  add("pusher", 8, 3, { dir: Direction.SOUTH, registers: [2, 4] });
  // Board lasers: emitter tiles block movement and fire each register.
  add("laser", 0, 7, { dir: Direction.EAST });
  add("laser", 11, 5, { dir: Direction.WEST });
  add("laser", 5, 0, { dir: Direction.SOUTH });
  // Repair tiles heal and move your archive.
  add("repair", 1, 5);
  add("repair", 10, 8);
  add("repair", 5, 10);
  // Checkpoints in order.
  add("checkpoint", 2, 8, { checkpoint: 1 });
  add("checkpoint", 9, 5, { checkpoint: 2 });
  add("checkpoint", 2, 2, { checkpoint: 3 });
  return {
    name: "Foundry Loop",
    gridSize: 12,
    tiles,
    starts: [
      { pos: { x: 2, y: 11 }, facing: Direction.NORTH },
      { pos: { x: 4, y: 11 }, facing: Direction.NORTH },
      { pos: { x: 7, y: 11 }, facing: Direction.NORTH },
      { pos: { x: 9, y: 11 }, facing: Direction.NORTH },
    ],
    checkpointCount: 3,
  };
}

export function tileAt(course: ClassicCourse, pos: Position): ClassicTile | undefined {
  return course.tiles.find((t) => samePos(t.pos, pos));
}

export function newClassicGame(
  players: { id: string; name: string; isBot: boolean; color: string }[],
  course: ClassicCourse = foundryLoopCourse()
): ClassicState {
  return {
    course,
    round: 1,
    winnerId: null,
    robots: players.map((p, i) => {
      const start = course.starts[i % course.starts.length];
      return {
        ...p,
        pos: { ...start.pos },
        facing: start.facing,
        damage: 0,
        lives: STARTING_LIVES,
        nextCheckpoint: 1,
        archive: { ...start.pos },
        archiveFacing: start.facing,
        locked: Array(REGISTERS).fill(null),
        lastProgram: Array(REGISTERS).fill(null),
        destroyed: false,
        eliminated: false,
        powerDown: false,
      };
    }),
  };
}

/** Cards dealt: 9 minus damage, never fewer than the open registers. */
export function handSize(damage: number): number {
  const locked = lockedCount(damage);
  return Math.max(REGISTERS - locked, 9 - damage);
}

/** Damage 5 locks register 5, damage 6 also locks 4, and so on. */
export function lockedCount(damage: number): number {
  return Math.max(0, Math.min(REGISTERS, damage - 4));
}

const DECK_PLAN: { kind: ClassicCardKind; count: number; base: number }[] = [
  { kind: "U_TURN", count: 6, base: 10 },
  { kind: "TURN_LEFT", count: 18, base: 70 },
  { kind: "TURN_RIGHT", count: 18, base: 80 },
  { kind: "BACK_UP", count: 6, base: 430 },
  { kind: "MOVE_1", count: 18, base: 490 },
  { kind: "MOVE_2", count: 12, base: 670 },
  { kind: "MOVE_3", count: 6, base: 790 },
];

export function buildDeck(): ClassicCard[] {
  const deck: ClassicCard[] = [];
  for (const { kind, count, base } of DECK_PLAN) {
    for (let i = 0; i < count; i++) {
      deck.push({ id: `${kind}-${i}`, kind, priority: base + i * 10 });
    }
  }
  return deck;
}

export type Rng = () => number;

export function shuffle<T>(items: T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Deal each active robot its hand for the round. Powered-down and
 * eliminated robots get no cards. Locked registers keep their cards
 * from the last program; if damage jumped past a register that has
 * no card yet, the first dealt card locks in there.
 */
export function dealHands(
  state: ClassicState,
  rng: Rng
): Record<string, ClassicCard[]> {
  const deck = shuffle(buildDeck(), rng);
  const hands: Record<string, ClassicCard[]> = {};
  for (const robot of state.robots) {
    if (robot.eliminated || robot.powerDown) {
      hands[robot.id] = [];
      continue;
    }
    const hand = deck.splice(0, handSize(robot.damage));
    const locks = lockedCount(robot.damage);
    robot.locked = Array.from({ length: REGISTERS }, (_, i) => {
      if (i < REGISTERS - locks) return null;
      return robot.lastProgram[i] ?? robot.locked[i] ?? hand.shift() ?? null;
    });
    hands[robot.id] = hand;
  }
  return hands;
}

const inBounds = (course: ClassicCourse, p: Position) =>
  p.x >= 0 && p.y >= 0 && p.x < course.gridSize && p.y < course.gridSize;

const blocksMovement = (course: ClassicCourse, p: Position) => {
  const tile = tileAt(course, p);
  return tile?.kind === "wall" || tile?.kind === "laser";
};

interface ExecContext {
  state: ClassicState;
  steps: ClassicStep[];
  healedThisRound: Set<string>;
}

function snapshot(ctx: ExecContext, narration: string, register: number | null) {
  ctx.steps.push({
    narration,
    register,
    robots: ctx.state.robots.map(cloneRobot),
  });
}

function destroy(ctx: ExecContext, robot: ClassicRobot, cause: string, register: number | null) {
  if (robot.destroyed || robot.eliminated) return;
  robot.destroyed = true;
  robot.lives -= 1;
  robot.damage = MAX_DAMAGE;
  if (robot.lives <= 0) robot.eliminated = true;
  snapshot(
    ctx,
    `${robot.name} is destroyed (${cause}). ${robot.eliminated ? "No lives left." : `${robot.lives} ${robot.lives === 1 ? "life" : "lives"} left.`}`,
    register
  );
}

/**
 * Move one robot one tile in a direction, pushing any chain of
 * robots ahead of it. Walls and laser emitters block the whole
 * chain. Pits and the board edge destroy whoever ends up there.
 * Returns narration fragments for pushes and falls.
 */
function moveOne(
  ctx: ExecContext,
  robot: ClassicRobot,
  dir: Direction,
  register: number | null
): string[] {
  const notes: string[] = [];
  const { course, robots } = ctx.state;
  const delta = DIRS[dir];
  // Build the chain of robots that would be pushed.
  const chain: ClassicRobot[] = [robot];
  let cursor = { x: robot.pos.x + delta.x, y: robot.pos.y + delta.y };
  while (true) {
    if (!inBounds(course, cursor)) break;
    if (blocksMovement(course, cursor)) return [`blocked by a wall`];
    const occupant = robots.find(
      (r) => !r.destroyed && !r.eliminated && r !== robot && samePos(r.pos, cursor)
    );
    if (!occupant) break;
    chain.push(occupant);
    cursor = { x: cursor.x + delta.x, y: cursor.y + delta.y };
  }
  // Shift the chain from the front backwards.
  for (let i = chain.length - 1; i >= 0; i--) {
    const member = chain[i];
    member.pos = { x: member.pos.x + delta.x, y: member.pos.y + delta.y };
    if (i > 0) notes.push(`pushes ${member.name} ${DIR_NAMES[dir].toLowerCase()}`);
    if (!inBounds(course, member.pos)) {
      destroy(ctx, member, "off the factory floor", register);
    } else if (tileAt(course, member.pos)?.kind === "pit") {
      destroy(ctx, member, "into a pit", register);
    }
  }
  return notes;
}

function applyCard(
  ctx: ExecContext,
  robot: ClassicRobot,
  card: ClassicCard,
  register: number
) {
  const label = CARD_LABELS[card.kind];
  if (robot.destroyed || robot.eliminated) {
    snapshot(ctx, `Register ${register}: ${robot.name} is wreckage and cannot run ${label}.`, register);
    return;
  }
  const notes: string[] = [];
  switch (card.kind) {
    case "TURN_LEFT":
      robot.facing = ((robot.facing + 3) % 4) as Direction;
      notes.push(`turns left to face ${DIR_NAMES[robot.facing].toLowerCase()}`);
      break;
    case "TURN_RIGHT":
      robot.facing = ((robot.facing + 1) % 4) as Direction;
      notes.push(`turns right to face ${DIR_NAMES[robot.facing].toLowerCase()}`);
      break;
    case "U_TURN":
      robot.facing = ((robot.facing + 2) % 4) as Direction;
      notes.push(`makes a U-turn to face ${DIR_NAMES[robot.facing].toLowerCase()}`);
      break;
    case "BACK_UP": {
      const back = ((robot.facing + 2) % 4) as Direction;
      notes.push(...moveOne(ctx, robot, back, register));
      if (!robot.destroyed) notes.unshift("backs up");
      break;
    }
    default: {
      const steps = card.kind === "MOVE_1" ? 1 : card.kind === "MOVE_2" ? 2 : 3;
      for (let s = 0; s < steps && !robot.destroyed; s++) {
        const before = { ...robot.pos };
        const stepNotes = moveOne(ctx, robot, robot.facing, register);
        notes.push(...stepNotes);
        if (samePos(before, robot.pos) && !robot.destroyed) break;
      }
      if (!robot.destroyed) notes.unshift(`moves ${steps}`);
    }
  }
  snapshot(
    ctx,
    `Register ${register}: ${robot.name} runs ${label} (priority ${card.priority}) and ${notes.join(", ") || "stays put"}.`,
    register
  );
}

function conveyorPhase(ctx: ExecContext, register: number, expressOnly: boolean) {
  const { course, robots } = ctx.state;
  const movers = robots.filter((r) => {
    if (r.destroyed || r.eliminated) return false;
    const tile = tileAt(course, r.pos);
    if (!tile) return false;
    return expressOnly ? tile.kind === "express" : tile.kind === "conveyor" || tile.kind === "express";
  });
  if (!movers.length) return;
  // Simultaneous: decide every destination from the same snapshot.
  const planned = movers.map((robot) => {
    const tile = tileAt(course, robot.pos)!;
    const delta = DIRS[tile.dir ?? Direction.NORTH];
    return { robot, dest: { x: robot.pos.x + delta.x, y: robot.pos.y + delta.y }, dir: tile.dir! };
  });
  const destCounts = new Map<string, number>();
  for (const p of planned) destCounts.set(tileKey(p.dest), (destCounts.get(tileKey(p.dest)) ?? 0) + 1);
  const movingIds = new Set<string>();
  for (const p of planned) {
    const blockedByWall = inBounds(course, p.dest) && blocksMovement(course, p.dest);
    const contested = (destCounts.get(tileKey(p.dest)) ?? 0) > 1;
    const occupant = robots.find(
      (r) => !r.destroyed && !r.eliminated && r !== p.robot && samePos(r.pos, p.dest)
    );
    const occupantMoving = occupant ? planned.some((q) => q.robot === occupant) : false;
    if (!blockedByWall && !contested && (!occupant || occupantMoving)) {
      movingIds.add(p.robot.id);
    }
  }
  const moved: string[] = [];
  for (const p of planned) {
    if (!movingIds.has(p.robot.id)) continue;
    p.robot.pos = p.dest;
    moved.push(`${p.robot.name} ${DIR_NAMES[p.dir].toLowerCase()}`);
    if (!inBounds(course, p.dest)) destroy(ctx, p.robot, "carried off the factory floor", register);
    else if (tileAt(course, p.dest)?.kind === "pit") destroy(ctx, p.robot, "carried into a pit", register);
  }
  if (moved.length) {
    snapshot(
      ctx,
      `Register ${register}: ${expressOnly ? "express conveyors" : "conveyors"} carry ${moved.join(", ")}.`,
      register
    );
  }
}

function pusherPhase(ctx: ExecContext, register: number) {
  const { course, robots } = ctx.state;
  for (const robot of robots) {
    if (robot.destroyed || robot.eliminated) continue;
    const tile = tileAt(course, robot.pos);
    if (tile?.kind !== "pusher" || !tile.registers?.includes(register)) continue;
    const dir = tile.dir ?? Direction.NORTH;
    const notes = moveOne(ctx, robot, dir, register);
    snapshot(
      ctx,
      `Register ${register}: a pusher shoves ${robot.name} ${DIR_NAMES[dir].toLowerCase()}${notes.length ? ` (${notes.join(", ")})` : ""}.`,
      register
    );
  }
}

function gearPhase(ctx: ExecContext, register: number) {
  const { course, robots } = ctx.state;
  const turned: string[] = [];
  for (const robot of robots) {
    if (robot.destroyed || robot.eliminated) continue;
    const tile = tileAt(course, robot.pos);
    if (tile?.kind === "gear_cw") {
      robot.facing = ((robot.facing + 1) % 4) as Direction;
      turned.push(`${robot.name} clockwise`);
    } else if (tile?.kind === "gear_ccw") {
      robot.facing = ((robot.facing + 3) % 4) as Direction;
      turned.push(`${robot.name} counter-clockwise`);
    }
  }
  if (turned.length) {
    snapshot(ctx, `Register ${register}: gears turn ${turned.join(", ")}.`, register);
  }
}

/** First robot a beam from `from` heading `dir` would hit. */
export function laserTarget(
  state: ClassicState,
  from: Position,
  dir: Direction,
  ignoreId?: string
): ClassicRobot | null {
  const delta = DIRS[dir];
  let cursor = { x: from.x + delta.x, y: from.y + delta.y };
  while (inBounds(state.course, cursor)) {
    if (blocksMovement(state.course, cursor)) return null;
    const hit = state.robots.find(
      (r) => !r.destroyed && !r.eliminated && r.id !== ignoreId && samePos(r.pos, cursor)
    );
    if (hit) return hit;
    cursor = { x: cursor.x + delta.x, y: cursor.y + delta.y };
  }
  return null;
}

function laserPhase(ctx: ExecContext, register: number) {
  const { course, robots } = ctx.state;
  // All beams are aimed from the same snapshot, then damage lands.
  const hits: { target: ClassicRobot; source: string }[] = [];
  for (const tile of course.tiles) {
    if (tile.kind !== "laser") continue;
    const target = laserTarget(ctx.state, tile.pos, tile.dir ?? Direction.NORTH);
    if (target) hits.push({ target, source: "a board laser" });
  }
  for (const robot of robots) {
    if (robot.destroyed || robot.eliminated) continue;
    const target = laserTarget(ctx.state, robot.pos, robot.facing, robot.id);
    if (target) hits.push({ target, source: `${robot.name}'s laser` });
  }
  for (const { target, source } of hits) {
    if (target.destroyed || target.eliminated) continue;
    target.damage += 1;
    snapshot(
      ctx,
      `Register ${register}: ${source} hits ${target.name} for 1 damage (${target.damage} total).`,
      register
    );
    if (target.damage >= MAX_DAMAGE) {
      destroy(ctx, target, "shot apart", register);
    }
  }
}

function registrationPhase(ctx: ExecContext, register: number) {
  const { course, robots } = ctx.state;
  for (const robot of robots) {
    if (robot.destroyed || robot.eliminated) continue;
    const tile = tileAt(course, robot.pos);
    if (!tile) continue;
    if (tile.kind === "checkpoint" && tile.checkpoint === robot.nextCheckpoint) {
      robot.archive = { ...robot.pos };
      robot.archiveFacing = robot.facing;
      robot.nextCheckpoint += 1;
      snapshot(
        ctx,
        `Register ${register}: ${robot.name} registers checkpoint ${tile.checkpoint}. Archive updated.`,
        register
      );
      if (tile.checkpoint >= course.checkpointCount) {
        ctx.state.winnerId = robot.id;
        snapshot(ctx, `${robot.name} registers the final checkpoint and wins the race.`, register);
        return;
      }
    } else if (tile.kind === "repair") {
      robot.archive = { ...robot.pos };
      robot.archiveFacing = robot.facing;
      if (!ctx.healedThisRound.has(robot.id) && robot.damage > 0) {
        robot.damage -= 1;
        ctx.healedThisRound.add(robot.id);
        snapshot(
          ctx,
          `Register ${register}: ${robot.name} repairs 1 damage (${robot.damage} total). Archive updated.`,
          register
        );
      }
    }
  }
}

/**
 * Execute one full round. `programs` maps robot id to its five
 * register cards (null for powered-down robots). Returns playback
 * steps; the state is mutated to the end-of-round position.
 */
export function executeRound(
  state: ClassicState,
  programs: Record<string, (ClassicCard | null)[]>
): ClassicStep[] {
  const ctx: ExecContext = { state, steps: [], healedThisRound: new Set() };
  for (const robot of state.robots) {
    robot.lastProgram = programs[robot.id] ?? Array(REGISTERS).fill(null);
  }
  snapshot(ctx, `Round ${state.round} begins. Programs are locked in.`, null);
  for (let register = 1; register <= REGISTERS; register++) {
    if (state.winnerId) break;
    const entries = state.robots
      .map((robot) => ({ robot, card: programs[robot.id]?.[register - 1] ?? null }))
      .filter((e) => e.card && !e.robot.eliminated)
      .sort((a, b) => b.card!.priority - a.card!.priority);
    for (const { robot, card } of entries) {
      if (state.winnerId) break;
      applyCard(ctx, robot, card!, register);
    }
    if (state.winnerId) break;
    conveyorPhase(ctx, register, true);
    conveyorPhase(ctx, register, false);
    pusherPhase(ctx, register);
    gearPhase(ctx, register);
    laserPhase(ctx, register);
    registrationPhase(ctx, register);
  }
  // Elimination ending: one robot left standing wins by survival.
  if (!state.winnerId) {
    const alive = state.robots.filter((r) => !r.eliminated);
    if (alive.length === 1 && state.robots.length > 1) {
      state.winnerId = alive[0].id;
      snapshot(ctx, `${alive[0].name} is the last robot standing and wins.`, null);
    }
  }
  return ctx.steps;
}

/**
 * Start the next round: respawn destroyed robots at their archive
 * (nearest free tile if occupied) with starting damage, and clear
 * damage for robots that declared power down.
 */
export function startNextRound(state: ClassicState): string[] {
  const notes: string[] = [];
  state.round += 1;
  for (const robot of state.robots) {
    if (robot.eliminated) continue;
    if (robot.destroyed) {
      robot.destroyed = false;
      robot.damage = RESPAWN_DAMAGE;
      robot.locked = Array(REGISTERS).fill(null);
      robot.lastProgram = Array(REGISTERS).fill(null);
      robot.pos = nearestFreeTile(state, robot.archive, robot.id);
      robot.facing = robot.archiveFacing;
      notes.push(
        `${robot.name} respawns at its archive (column ${robot.pos.x + 1}, row ${robot.pos.y + 1}) with ${RESPAWN_DAMAGE} damage.`
      );
    } else if (robot.powerDown) {
      robot.damage = 0;
      robot.locked = Array(REGISTERS).fill(null);
      notes.push(`${robot.name} powers back up with all damage cleared.`);
    }
    robot.powerDown = false;
  }
  return notes;
}

function nearestFreeTile(state: ClassicState, wanted: Position, selfId: string): Position {
  const occupied = (p: Position) =>
    state.robots.some(
      (r) => r.id !== selfId && !r.destroyed && !r.eliminated && samePos(r.pos, p)
    );
  if (!occupied(wanted) && !blocksMovement(state.course, wanted)) return { ...wanted };
  for (let radius = 1; radius < state.course.gridSize; radius++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dy = -radius; dy <= radius; dy++) {
        const p = { x: wanted.x + dx, y: wanted.y + dy };
        if (!inBounds(state.course, p) || occupied(p)) continue;
        const tile = tileAt(state.course, p);
        if (tile?.kind === "wall" || tile?.kind === "laser" || tile?.kind === "pit") continue;
        return p;
      }
    }
  }
  return { ...wanted };
}
