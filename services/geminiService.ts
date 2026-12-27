import { BattleState, BotPersonality, CommandType, RobotState } from "../src/types";
import { DIRECTIONS, isSamePos, BOT_MAX_COMMANDS } from "../src/game/utils";
import { commandLimitFor } from "../src/game/specials";
import { cleanHand, isCardCommand, normalizeCardHandSize } from "../src/game/cards";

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
 * coins, board, bullets, the bot's own hidden mines, plus the
 * bot's OWN card hand. It never sees anyone's
 * programmed moves, anyone else's cards, or anyone else's mines.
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
  if (!robot) return { commands: Array(limit).fill(CommandType.MOVE_FORWARD), cardId: null, cardTrashId: null };
  if (state.isTest) return { commands: Array(limit).fill(CommandType.STAY), cardId: null, cardTrashId: null };

  await new Promise((resolve) => setTimeout(resolve, 300));

  const personality = botPersonality(robot);
  // Backward/Shoot/Shield/Blast/Mine/Laser are cards the bot may
  // only play from its own hand; constants are Left/Forward/
  // Right/Stay.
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
    // Anyone might hold a Laser card for their facing line; a
    // Blast card could come from any adjacent robit's hand.
    others.some((o) => {
      const d = DIRECTIONS[o.facing];
      return (
        (d.dx !== 0 && o.position.y === robot.position.y &&
          Math.sign(robot.position.x - o.position.x) === d.dx) ||
        (d.dy !== 0 && o.position.x === robot.position.x &&
          Math.sign(robot.position.y - o.position.y) === d.dy)
      );
    }) ||
    others.some(
      (o) =>
        Math.abs(o.position.x - robot.position.x) <= 1 &&
        Math.abs(o.position.y - robot.position.y) <= 1
    );
  const leading =
    robot.coins > 0 && others.every((o) => robot.coins >= o.coins);

  // --- Board knowledge a player would use, from public state ---
  const hazards = state.hazards ?? [];
  const hazardAt = (pos: { x: number; y: number }) =>
    hazards.filter((h) => isSamePos(h.pos, pos));
  const wallAt = (pos: { x: number; y: number }) =>
    walls.some((w) => isSamePos(w, pos));
  const inBounds = (pos: { x: number; y: number }) =>
    pos.x >= 0 && pos.x < gridSize && pos.y >= 0 && pos.y < gridSize;
  // BFS distance fields around walls, one per coin and per spawner
  // due by next turn, so routing values real path length instead
  // of Manhattan distance through walls.
  const distanceField = (target: { x: number; y: number }) => {
    const dist = new Map<string, number>([[`${target.x},${target.y}`, 0]]);
    const queue = [target];
    while (queue.length) {
      const cur = queue.shift()!;
      const d = dist.get(`${cur.x},${cur.y}`)!;
      for (const delta of DIRECTIONS) {
        const next = { x: cur.x + delta.dx, y: cur.y + delta.dy };
        const key = `${next.x},${next.y}`;
        if (!inBounds(next) || wallAt(next) || dist.has(key)) continue;
        dist.set(key, d + 1);
        queue.push(next);
      }
    }
    return dist;
  };
  const turnCount = state.turnCount || 1;
  const dueSpawners = hazards.filter(
    (h) => h.type === "COIN_SPAWNER" &&
      (h.nextSpawnTurn === undefined || h.nextSpawnTurn <= turnCount + 1) &&
      !boardCoins.some((c) => isSamePos(c, h.pos))
  );
  const coinFields = new Map(boardCoins.map((c) => [c, distanceField(c)]));
  const spawnerFields = dueSpawners.map((h) => distanceField(h.pos));
  // A coin an opponent can reach well before this bot is likely
  // theirs: discount planning around it.
  const contested = (coin: { x: number; y: number }) => {
    const field = coinFields.get(coin as any);
    const mine = field?.get(`${robot.position.x},${robot.position.y}`) ?? 99;
    const theirs = others.length
      ? Math.min(...others.map((o) => field?.get(`${o.position.x},${o.position.y}`) ?? 99))
      : 99;
    return theirs + 1 < mine;
  };
  // Bullets advance one tile at each round start: the tile a
  // bullet will enter in round `slot + 1` is dangerous to end a
  // command on (unless the bot shields, valued separately).
  const bulletDanger = (pos: { x: number; y: number }, slot: number) =>
    (state.bullets ?? []).some((b) => {
      if (b.ownerId === robot.id) return false;
      const d = DIRECTIONS[b.direction];
      const tile = { x: b.pos.x + d.dx * (slot + 1), y: b.pos.y + d.dy * (slot + 1) };
      return isSamePos(tile, pos) && !wallAt(tile);
    });
  const ownArmedMines = (state.mines ?? []).filter(
    (m) => m.ownerId === robot.id && m.armed
  );
  const riskScale = personality === "hunter" ? 0.5 : personality === "defender" ? 1.4 : 1;

  // Simulate a sequence the way the board will actually treat it:
  // oil slides and warps teleport during the move; rotators and
  // magnets resolve once at register end, after conveyors ride
  // one tile, so facing/position during the register are the
  // pre-hazard ones. Magnets pull once, spawner timing
  // and bullet trajectories count, and ending a slot in an
  // opponent's likely Laser/Blast line costs a little. System
  // shocks reroll after lock-in, so their current tiles are
  // deliberately ignored. Also records pos/facing before each
  // slot so a card can be valued where it would actually fire.
  const simulate = (seq: CommandType[]) => {
    let pos = { ...robot.position };
    let facing = robot.facing;
    let coinsCollected = 0;
    let bonus = 0;
    let magnetPulled = false;
    let pendingRotation = 0;
    const coinsLeft = [...boardCoins];
    const before: { pos: { x: number; y: number }; facing: number }[] = [];
    const collectAt = () => {
      const idx = coinsLeft.findIndex((c) => isSamePos(c, pos));
      if (idx !== -1) {
        coinsCollected += contested(coinsLeft[idx]) ? 0.55 : 1;
        coinsLeft.splice(idx, 1);
      }
    };
    const stepIn = (direction: number): boolean => {
      const delta = DIRECTIONS[direction];
      const next = { x: pos.x + delta.dx, y: pos.y + delta.dy };
      if (!inBounds(next) || wallAt(next)) return false;
      // Opponents will move, but driving straight into where one
      // stands is still likely to fail or collide: soft penalty.
      if (others.some((o) => isSamePos(o.position, next))) bonus -= 25 * riskScale;
      pos = next;
      collectAt();
      return true;
    };
    const resolveLanding = (travelDir: number) => {
      for (let guard = 0; guard < 8; guard++) {
        const here = hazardAt(pos);
        const warp = here.find((h) => h.type === "WARP" && h.targetPos);
        if (warp?.targetPos) {
          pos = { ...warp.targetPos };
          collectAt();
          // A warp ends hazard resolution for that move:
          // destination rotators do not fire.
          break;
        }
        const rotator = here.find(
          (h) => h.type === "INSTANT_ROTATOR_CW" || h.type === "INSTANT_ROTATOR_CCW"
        );
        if (rotator) {
          // Queued for the register-end phase, not applied
          // mid-register.
          pendingRotation =
            (pendingRotation + (rotator.type === "INSTANT_ROTATOR_CW" ? 1 : 3)) % 4;
        }
        if (here.some((h) => h.type === "SLICK")) {
          if (!stepIn(travelDir)) break;
          continue;
        }
        break;
      }
      if (ownArmedMines.some((m) => isSamePos(m.pos, pos))) {
        bonus -= 700; // stepping on your own armed mine loses a coin
      }
    };
    const magnetSweep = () => {
      if (magnetPulled) return;
      const magnet = hazards.find(
        (h) => h.type === "MAGNET" &&
          Math.abs(h.pos.x - pos.x) <= 1 && Math.abs(h.pos.y - pos.y) <= 1 &&
          !isSamePos(h.pos, pos)
      );
      if (magnet) {
        magnetPulled = true;
        pos = { ...magnet.pos };
        collectAt();
      }
    };
    seq.forEach((cmd, slot) => {
      before.push({ pos: { ...pos }, facing });
      const move = (direction: number) => {
        if (stepIn(direction)) resolveLanding(direction);
      };
      if (cmd === CommandType.TURN_LEFT) facing = (facing + 3) % 4;
      else if (cmd === CommandType.TURN_RIGHT) facing = (facing + 1) % 4;
      else if (cmd === CommandType.MOVE_FORWARD) move(facing);
      else if (cmd === CommandType.MOVE_BACKWARD) move((facing + 2) % 4);
      else if (cmd === CommandType.CARD_DOUBLE_FORWARD) { move(facing); move(facing); }
      else if (cmd === CommandType.CARD_FORWARD_3) { move(facing); move(facing); move(facing); }
      else if (cmd === CommandType.CARD_U_TURN) facing = (facing + 2) % 4;
      else if (cmd === CommandType.CARD_SIDESTEP_LEFT) move((facing + 3) % 4);
      else if (cmd === CommandType.CARD_SIDESTEP_RIGHT) move((facing + 1) % 4);
      else if (cmd === CommandType.CARD_BACKSTEP || cmd === CommandType.CARD_BACKWARD) move((facing + 2) % 4);
      else if (cmd === CommandType.CARD_MAGNET_PULL) {
        for (let i = coinsLeft.length - 1; i >= 0; i--) {
          const c = coinsLeft[i];
          if (Math.abs(c.x - pos.x) <= 1 && Math.abs(c.y - pos.y) <= 1) {
            coinsCollected += contested(c) ? 0.55 : 1;
            coinsLeft.splice(i, 1);
          }
        }
      } else if (cmd.startsWith("CARD_WARP_")) {
        const empty = !wallAt(pos) && !hazardAt(pos).length &&
          !coinsLeft.some((c) => isSamePos(c, pos)) &&
          !others.some((o) => isSamePos(o.position, pos));
        bonus += empty ? 8 : -200;
      }
      // Conveyors carry every rider one tile after each register;
      // turning belts never rotate facing.
      const belt = hazardAt(pos).find((h) => h.type === "CONVEYOR" && h.dir !== undefined);
      if (belt && stepIn(belt.dir!)) resolveLanding(belt.dir!);
      // Register-end hazard phase: queued rotation, then magnet.
      facing = (facing + pendingRotation) % 4;
      pendingRotation = 0;
      magnetSweep();
      collectAt();
      // Timing risks for ending this slot here.
      if (bulletDanger(pos, slot)) bonus -= 260 * riskScale;
      const inLaserLine = others.some((o) => {
        const d = DIRECTIONS[o.facing];
        const aligned = d.dx !== 0
          ? o.position.y === pos.y && Math.sign(pos.x - o.position.x) === d.dx
          : o.position.x === pos.x && Math.sign(pos.y - o.position.y) === d.dy;
        if (!aligned) return false;
        let x = o.position.x + d.dx, y = o.position.y + d.dy;
        while (x !== pos.x || y !== pos.y) {
          if (wallAt({ x, y })) return false;
          x += d.dx; y += d.dy;
        }
        return true;
      });
      if (inLaserLine && robot.coins > 0) bonus -= 45 * riskScale;
      if (others.some((o) =>
        Math.abs(o.position.x - pos.x) <= 1 && Math.abs(o.position.y - pos.y) <= 1 &&
        !isSamePos(o.position, pos))) {
        bonus -= 18 * riskScale; // Blast-card adjacency
      }
    });
    // Route value: nearest reachable coin (uncontested preferred)
    // or spawner due by next turn, by real path length.
    let minDist = 0;
    const targets: number[] = [];
    for (const coin of coinsLeft) {
      const d = coinFields.get(coin as any)?.get(`${pos.x},${pos.y}`);
      if (d !== undefined) targets.push(d + (contested(coin) ? 3 : 0));
    }
    for (const field of spawnerFields) {
      const d = field.get(`${pos.x},${pos.y}`);
      if (d !== undefined) targets.push(d + 1);
    }
    if (targets.length) minDist = Math.min(...targets);
    else if (coinsLeft.length || dueSpawners.length) minDist = 24;
    // Camping a spawner that pays out next turn is worth a nudge.
    if (dueSpawners.some((h) => isSamePos(h.pos, pos))) bonus += 60;
    const stayPenalty = seq.filter((c) => c === CommandType.STAY).length * 5;
    return {
      score: coinsCollected * 1000 - minDist * 12 - stayPenalty + bonus,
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
    // Converted cards value like their old special.
    const effect = (type as string).replace("CARD_", "") as CommandType;
    if (effect === CommandType.SHIELD) {
      if (!threatened && !leading) return personality === "defender" ? 10 : -50;
      const base = personality === "defender" ? 420 : personality === "balanced" ? 300 : 180;
      // Earlier shield covers more of the turn.
      return base - slot * 25 + robot.coins * 20;
    }
    if (effect === CommandType.MINE) {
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
    if (effect === CommandType.SHOOT || effect === CommandType.LASER) {
      const d = DIRECTIONS[facing];
      hits = others.filter((o) => {
        const aligned = d.dx !== 0
          ? o.position.y === pos.y && Math.sign(o.position.x - pos.x) === d.dx
          : o.position.x === pos.x && Math.sign(o.position.y - pos.y) === d.dy;
        if (!aligned) return false;
        if (effect !== CommandType.LASER) return true;
        // Laser stops at walls: no hit through a wall tile.
        let x = pos.x + d.dx, y = pos.y + d.dy;
        while (x !== o.position.x || y !== o.position.y) {
          if (walls.some((w) => isSamePos(w, { x, y }))) return false;
          x += d.dx; y += d.dy;
        }
        return true;
      });
      if (effect === CommandType.SHOOT && hits.length) {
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
    } else if (effect === CommandType.BLAST) {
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

  // Score every base sequence once, keep the best few hundred, then
  // try swapping one slot for a special or for a card from the
  // bot's own queue. (Swapping against all base sequences for every
  // special and card type would stall the turn.)
  const scored = sequences
    .map((seq) => ({ seq, ...simulate(seq) }))
    .sort((a, b) => b.score - a.score);
  let best: PathResult | null = scored.length
    ? { commands: scored[0].seq, score: scored[0].score }
    : null;
  let bestCardId: string | null = null;

  const hand = normalizeCardHandSize(state.cardHandSize) > 0
    ? cleanHand(robot.cardHand, state.enabledCards)
    : [];
  const cardCandidates = [...new Map(hand.map((c) => [c.type, c])).values()];
  // Best swap gain per card type, for the trash decision below.
  const cardGain = new Map<string, number>();

  for (const { seq, before } of scored.slice(0, 256)) {
    for (const card of cardCandidates) {
      for (let slot = 0; slot < limit; slot++) {
        // A card takes a register slot: swap it in, replacing
        // the normal command that would have used that slot.
        const swapped = [...seq];
        swapped[slot] = card.type;
        // Small bonus for spending the card: it refills next turn,
        // so a card line that ties a plain line is worth taking.
        // Converted action cards (Shoot/Shield/Blast/Mine/Laser)
        // also earn their effect value at that slot.
        const effectValue = [CommandType.CARD_SHOOT, CommandType.CARD_SHIELD, CommandType.CARD_BLAST, CommandType.CARD_MINE, CommandType.CARD_LASER].includes(card.type)
          ? Math.max(0, specialValue(card.type, before[slot].pos, before[slot].facing, slot))
          : 0;
        const total = simulate(swapped).score + 3 + effectValue;
        const gain = total - (scored[0]?.score ?? 0);
        if (gain > (cardGain.get(card.type) ?? -Infinity)) {
          cardGain.set(card.type, gain);
        }
        if (!best || total > best.score) {
          best = { commands: swapped, score: total };
          bestCardId = card.id;
        }
      }
    }
  }

  let commands = best?.commands || Array(limit).fill(CommandType.MOVE_FORWARD);
  const cardPlays: { type: CommandType; cardId: string }[] = [];
  if (bestCardId) {
    const first = hand.find((c) => c.id === bestCardId);
    if (first) cardPlays.push({ type: first.type, cardId: first.id });
  }
  // Any number of cards may be played, each taking a register
  // slot: greedily swap each remaining card from the bot's own
  // hand into a slot wherever it improves the simulated line
  // (small spend bonus, hands refill).
  let currentScore = simulate(commands).score + cardPlays.length * 3;
  for (const card of hand) {
    if (cardPlays.some((p) => p.cardId === card.id)) continue;
    let bestInsert: { seq: CommandType[]; score: number } | null = null;
    const currentBefore = simulate(commands).before;
    for (let slot = 0; slot < commands.length; slot++) {
      if (isCardCommand(commands[slot])) continue;
      const seq = [...commands];
      seq[slot] = card.type;
      const effectValue = [CommandType.CARD_SHOOT, CommandType.CARD_SHIELD, CommandType.CARD_BLAST, CommandType.CARD_MINE, CommandType.CARD_LASER].includes(card.type)
        ? Math.max(0, specialValue(card.type, currentBefore[slot].pos, currentBefore[slot].facing, slot))
        : 0;
      const score = simulate(seq).score + (cardPlays.length + 1) * 3 + effectValue;
      if (!bestInsert || score > bestInsert.score) bestInsert = { seq, score };
    }
    if (bestInsert && bestInsert.score > currentScore) {
      commands = bestInsert.seq;
      currentScore = bestInsert.score;
      cardPlays.push({ type: card.type, cardId: card.id });
    }
  }
  const playedCard = cardPlays.length > 0;
  // Trash decision (only when no card is played): cycle a
  // duplicate, or the least useful card when every
  // card line was clearly worse than the plain program. The
  // replacement is dealt after the turn, same as for humans.
  let cardTrashId: string | null = null;
  if (!playedCard && hand.length > 0) {
    const counts = new Map<string, number>();
    for (const c of hand) counts.set(c.type, (counts.get(c.type) ?? 0) + 1);
    const duplicate = hand.find((c) => (counts.get(c.type) ?? 0) > 1);
    if (duplicate) cardTrashId = duplicate.id;
    else if (hand.length >= 3) {
      const worst = [...hand].sort((a,b)=>(cardGain.get(a.type)??0)-(cardGain.get(b.type)??0))[0];
      if (worst && (cardGain.get(worst.type) ?? 0) < -40) cardTrashId = worst.id;
    }
  }

  return {
    commands,
    cardId: playedCard ? cardPlays[0].cardId : null,
    cardPlays,
    cardTrashId,
  };
}
