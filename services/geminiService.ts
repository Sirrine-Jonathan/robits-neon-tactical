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
  // Laser is constant; Backward/Shoot/Shield/Blast/Mine are cards
  // the bot may only play from its own hand.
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
    // Anyone can Laser down their facing line; a Blast card could
    // come from any adjacent robit's private hand.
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

  // Simulate a base sequence; also record pos/facing before each slot
  // so a special can be evaluated where it would actually fire.
  const simulate = (seq: CommandType[]) => {
    let pos = { ...robot.position };
    let facing = robot.facing;
    let coinsCollected = 0;
    let bonus = 0;
    const coinsLeft = [...boardCoins];
    const before: { pos: { x: number; y: number }; facing: number }[] = [];
    for (const cmd of seq) {
      before.push({ pos: { ...pos }, facing });
      const stepIn = (direction: number) => {
        const delta = DIRECTIONS[direction];
        const next = { x: pos.x + delta.dx, y: pos.y + delta.dy };
        const inBounds = next.x >= 0 && next.x < gridSize && next.y >= 0 && next.y < gridSize;
        if (inBounds && !walls.some((w) => isSamePos(w, next))) {
          pos = next;
          const idx = coinsLeft.findIndex((c) => isSamePos(c, pos));
          if (idx !== -1) { coinsCollected++; coinsLeft.splice(idx, 1); }
        }
      };
      if (cmd === CommandType.TURN_LEFT) facing = (facing + 3) % 4;
      else if (cmd === CommandType.TURN_RIGHT) facing = (facing + 1) % 4;
      else if (cmd === CommandType.MOVE_FORWARD) stepIn(facing);
      else if (cmd === CommandType.MOVE_BACKWARD) stepIn((facing + 2) % 4);
      else if (cmd === CommandType.CARD_DOUBLE_FORWARD) { stepIn(facing); stepIn(facing); }
      else if (cmd === CommandType.CARD_FORWARD_3) { stepIn(facing); stepIn(facing); stepIn(facing); }
      else if (cmd === CommandType.CARD_U_TURN) facing = (facing + 2) % 4;
      else if (cmd === CommandType.CARD_SIDESTEP_LEFT) stepIn((facing + 3) % 4);
      else if (cmd === CommandType.CARD_SIDESTEP_RIGHT) stepIn((facing + 1) % 4);
      else if (cmd === CommandType.CARD_BACKSTEP || cmd === CommandType.CARD_BACKWARD) stepIn((facing + 2) % 4);
      else if (cmd === CommandType.CARD_MAGNET_PULL) {
        for (let i = coinsLeft.length - 1; i >= 0; i--) {
          const c = coinsLeft[i];
          if (Math.abs(c.x - pos.x) <= 1 && Math.abs(c.y - pos.y) <= 1) {
            coinsCollected++;
            coinsLeft.splice(i, 1);
          }
        }
      } else if (cmd.startsWith("CARD_WARP_")) {
        // Endpoints only place on empty tiles (apart from the
        // placer); a warp card on a hazard/coin/wall tile would
        // bounce back to hand and waste the slot.
        const empty = !walls.some((w) => isSamePos(w, pos)) &&
          !state.hazards.some((h) => isSamePos(h.pos, pos)) &&
          !coinsLeft.some((c) => isSamePos(c, pos)) &&
          !others.some((o) => isSamePos(o.position, pos));
        bonus += empty ? 8 : -200;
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
      score: coinsCollected * 1000 - minDist - stayPenalty + bonus,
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
    // Converted cards value like their old special; Laser is constant.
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
    for (const special of [CommandType.LASER]) {
      for (let slot = 0; slot < limit; slot++) {
        const value = specialValue(special, before[slot].pos, before[slot].facing, slot);
        if (value <= 0) continue;
        const swapped = [...seq];
        swapped[slot] = special;
        const baseScore = simulate(
          swapped.map((c) => (c === special ? CommandType.STAY : c))
        ).score;
        const total = baseScore + value;
        if (!best || total > best.score) {
          best = { commands: swapped, score: total };
          bestCardId = null;
        }
      }
    }
    for (const card of cardCandidates) {
      for (let slot = 0; slot < limit; slot++) {
        // A card takes a register slot: swap it in, replacing
        // the normal command that would have used that slot.
        const swapped = [...seq];
        swapped[slot] = card.type;
        // Small bonus for spending the card: it refills next turn,
        // so a card line that ties a plain line is worth taking.
        // Converted action cards (Shoot/Shield/Blast/Mine) also
        // earn their effect value at that slot.
        const effectValue = [CommandType.CARD_SHOOT, CommandType.CARD_SHIELD, CommandType.CARD_BLAST, CommandType.CARD_MINE].includes(card.type)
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
    for (let slot = 0; slot < commands.length; slot++) {
      if (isCardCommand(commands[slot])) continue;
      const seq = [...commands];
      seq[slot] = card.type;
      const score = simulate(seq).score + (cardPlays.length + 1) * 3;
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
