import { BattleState, BotPersonality, CommandType, RobotState } from "../src/types";
import { DIRECTIONS, isSamePos, BOT_MAX_COMMANDS } from "../src/game/utils";
import { normalizeSpecialMoves, commandLimitFor } from "../src/game/specials";

const BASE_COMMANDS = [
  CommandType.MOVE_FORWARD,
  CommandType.TURN_LEFT,
  CommandType.TURN_RIGHT,
  CommandType.STAY,
];

interface PathResult {
  commands: CommandType[];
  score: number;
}

const PERSONALITY_CYCLE: BotPersonality[] = ["hunter", "defender", "balanced"];

export function botPersonality(robot: RobotState): BotPersonality {
  if (robot.botPersonality) return robot.botPersonality;
  const idx = Math.abs([...robot.name].reduce((a, c) => a + c.charCodeAt(0), 0));
  return PERSONALITY_CYCLE[idx % PERSONALITY_CYCLE.length];
}

/**
 * Arcade bot planner. Uses ONLY public state: positions, facing,
 * coins, board, bullets, and the bot's own hidden mines. It never
 * sees anyone's programmed moves or anyone else's mines.
 *
 * Personalities:
 * - hunter: offensive, shoots/blasts the leader and anyone close to
 *   winning, shields only when clearly threatened or leading.
 * - defender: non-antagonistic, prioritizes coins and shielding
 *   when threatened or leading; only attacks a runaway leader.
 * - balanced: mixes both, attacks good targets, shields on threat.
 */
export async function getEnemyMove(state: BattleState, robotId: string) {
  const robot = state.enemies.find((e) => e.id === robotId);
  const limit = commandLimitFor(robot, BOT_MAX_COMMANDS);
  if (!robot) return { commands: Array(limit).fill(CommandType.MOVE_FORWARD) };
  if (state.isTest) return { commands: Array(limit).fill(CommandType.STAY) };

  await new Promise((resolve) => setTimeout(resolve, 300));

  const personality = botPersonality(robot);
  const specials = normalizeSpecialMoves(state.specialMoves);
  const others = [state.playerRobot, ...state.enemies].filter(
    (r) => r && r.id !== robot.id
  );
  const coinsToWin = state.coinsToWin || 10;
  const boardCoins = state.coins;
  const walls = state.walls;
  const gridSize = state.gridSize;

  // Target value: coins held plus closeness to winning dominate.
  const targetValue = (r: RobotState) =>
    r.coins * 40 + Math.max(0, r.coins - (coinsToWin - 3)) * 160;

  const threatened =
    (specials.includes(CommandType.SHOOT) &&
      others.some((o) => {
        const d = DIRECTIONS[o.facing];
        return (
          (d.dx !== 0 && o.position.y === robot.position.y &&
            Math.sign(robot.position.x - o.position.x) === d.dx) ||
          (d.dy !== 0 && o.position.x === robot.position.x &&
            Math.sign(robot.position.y - o.position.y) === d.dy)
        );
      })) ||
    (specials.includes(CommandType.BLAST) &&
      others.some(
        (o) =>
          Math.abs(o.position.x - robot.position.x) <= 1 &&
          Math.abs(o.position.y - robot.position.y) <= 1
      ));
  const leading =
    robot.coins > 0 && others.every((o) => robot.coins >= o.coins);

  // Simulate a base sequence; also record pos/facing before each slot
  // so a special can be evaluated where it would actually fire.
  const simulate = (seq: CommandType[]) => {
    let pos = { ...robot.position };
    let facing = robot.facing;
    let coinsCollected = 0;
    const coinsLeft = [...boardCoins];
    const before: { pos: { x: number; y: number }; facing: number }[] = [];
    for (const cmd of seq) {
      before.push({ pos: { ...pos }, facing });
      if (cmd === CommandType.TURN_LEFT) facing = (facing + 3) % 4;
      else if (cmd === CommandType.TURN_RIGHT) facing = (facing + 1) % 4;
      else if (cmd === CommandType.MOVE_FORWARD) {
        const delta = DIRECTIONS[facing];
        const next = { x: pos.x + delta.dx, y: pos.y + delta.dy };
        const inBounds = next.x >= 0 && next.x < gridSize && next.y >= 0 && next.y < gridSize;
        if (inBounds && !walls.some((w) => isSamePos(w, next))) {
          pos = next;
          const idx = coinsLeft.findIndex((c) => isSamePos(c, pos));
          if (idx !== -1) { coinsCollected++; coinsLeft.splice(idx, 1); }
        }
      }
    }
    let minDist = 0;
    if (coinsLeft.length) {
      minDist = Math.min(...coinsLeft.map(
        (c) => Math.abs(pos.x - c.x) + Math.abs(pos.y - c.y)
      ));
    }
    const stayPenalty = seq.filter((c) => c === CommandType.STAY).length * 5;
    return {
      score: coinsCollected * 1000 - minDist - stayPenalty,
      before,
    };
  };

  // Value of firing a special from a given pos/facing, against the
  // public positions of the other robits (assumed where they stand;
  // the bot cannot know their programs).
  const specialValue = (
    type: CommandType,
    pos: { x: number; y: number },
    facing: number,
    slot: number
  ): number => {
    if (type === CommandType.SHIELD) {
      if (!threatened && !leading) return personality === "defender" ? 10 : -50;
      const base = personality === "defender" ? 420 : personality === "balanced" ? 300 : 180;
      // Earlier shield covers more of the turn.
      return base - slot * 25 + robot.coins * 20;
    }
    if (type === CommandType.MINE) {
      // Worth placing where opponents are close enough to plausibly
      // cross this tile, or to guard a lead. Not on a coin spawner.
      if (state.hazards.some((h) => h.type === "COIN_SPAWNER" && isSamePos(h.pos, pos))) return -100;
      // Only this bot's own mines are visible to it; other robits'
      // hidden mines must not influence planning (no leaks).
      if ((state.mines ?? []).some((m) => m.ownerId === robot.id && isSamePos(m.pos, pos))) return -100;
      const nearest = others.length
        ? Math.min(...others.map((o) =>
            Math.abs(o.position.x - pos.x) + Math.abs(o.position.y - pos.y)))
        : 99;
      if (nearest > 3 && !leading) return -50;
      const base = personality === "defender" ? 260 : personality === "balanced" ? 220 : 170;
      return base - nearest * 30 + (leading ? 80 : 0);
    }
    let hits: RobotState[] = [];
    if (type === CommandType.SHOOT || type === CommandType.LASER) {
      const d = DIRECTIONS[facing];
      hits = others.filter((o) =>
        d.dx !== 0
          ? o.position.y === pos.y && Math.sign(o.position.x - pos.x) === d.dx
          : o.position.x === pos.x && Math.sign(o.position.y - pos.y) === d.dy
      );
      if (type === CommandType.SHOOT && hits.length) {
        // Temporal bullet: it takes a round per tile, so distant
        // targets will likely have moved. Discount by distance to
        // the nearest hit; laser is instant and undiscounted.
        const dist = Math.min(...hits.map((h) =>
          Math.abs(h.position.x - pos.x) + Math.abs(h.position.y - pos.y)));
        const raw = hits.reduce((sum, h) => sum + 120 + targetValue(h), 0);
        const discounted = raw / (1 + dist * 0.45);
        if (personality === "hunter") return discounted * 1.4;
        if (personality === "balanced") return discounted;
        const runaway = hits.some((h) => h.coins >= coinsToWin - 2);
        return runaway ? discounted : discounted * 0.08;
      }
    } else if (type === CommandType.BLAST) {
      hits = others.filter(
        (o) => Math.abs(o.position.x - pos.x) <= 1 && Math.abs(o.position.y - pos.y) <= 1
      );
    }
    if (!hits.length) return -100;
    const raw = hits.reduce((sum, h) => sum + 120 + targetValue(h), 0);
    if (personality === "hunter") return raw * 1.4;
    if (personality === "balanced") return raw;
    // Defender: non-antagonistic unless someone is about to win.
    const runaway = hits.some((h) => h.coins >= coinsToWin - 2);
    return runaway ? raw : raw * 0.08;
  };

  const sequences: CommandType[][] = [];
  const generate = (current: CommandType[]) => {
    if (current.length === limit) { sequences.push([...current]); return; }
    for (const cmd of BASE_COMMANDS) {
      current.push(cmd);
      generate(current);
      current.pop();
    }
  };
  generate([]);

  let best: PathResult | null = null;
  for (const seq of sequences) {
    const { score, before } = simulate(seq);
    if (!best || score > best.score) best = { commands: seq, score };
    // Consider swapping one slot for an enabled special.
    for (const special of specials) {
      for (let slot = 0; slot < limit; slot++) {
        const value = specialValue(special, before[slot].pos, before[slot].facing, slot);
        if (value <= 0) continue;
        // Swapping out a move costs its coin-path value; approximate
        // by resimulating the swapped sequence's base score.
        const swapped = [...seq];
        swapped[slot] = special;
        const baseScore = simulate(
          swapped.map((c) => (c === special ? CommandType.STAY : c))
        ).score;
        const total = baseScore + value;
        if (!best || total > best.score) best = { commands: swapped, score: total };
      }
    }
  }

  return { commands: best?.commands || Array(limit).fill(CommandType.MOVE_FORWARD) };
}
