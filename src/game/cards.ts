import { CardType, Command, CommandType, HandCard, ProgramSubmission } from "../types";

/**
 * Cards: a private hand of movement cards dealt to every player.
 * Host configures hand size 0, 3, or 6 (default 3). Only owner sees types;
 * opponents see cardCount. Per turn play any number of cards, each
 * taking one of your register slots, and/or trash one. Used/trashed cards refill after the turn. Bots use own
 * hand only. Forward 3 is rare: 5% of deals.
 */

export const CARD_OPTIONS: { id: CardType; label: string; short: string; desc: string; weight: number }[] = [
  {
    id: CommandType.CARD_DOUBLE_FORWARD,
    label: "Double Forward",
    short: "2× Forward",
    desc: "move forward two tiles, one tile at a time (coins and hazards resolve on each tile).", weight: 19,
  },
  {
    id: CommandType.CARD_U_TURN,
    label: "U-Turn",
    short: "U-Turn",
    desc: "turn 180 degrees.", weight: 19,
  },
  {
    id: CommandType.CARD_SIDESTEP_LEFT,
    label: "Sidestep Left",
    short: "Step Left",
    desc: "move one tile to your left without turning. Your facing does not change.", weight: 19,
  },
  {
    id: CommandType.CARD_SIDESTEP_RIGHT,
    label: "Sidestep Right",
    short: "Step Right",
    desc: "move one tile to your right without turning. Your facing does not change.", weight: 19,
  },
  {
    id: CommandType.CARD_BACKSTEP,
    label: "Backstep",
    short: "Backstep",
    desc: "move one tile backward without turning. Your facing does not change.", weight: 19,
  },
  {
    id: CommandType.CARD_FORWARD_3,
    label: "Forward 3",
    short: "3× Forward",
    desc: "Rare. move forward three tiles, one tile at a time (coins and hazards resolve on each tile).", weight: 5,
  },
];

export const CARD_TYPES = CARD_OPTIONS.map((o) => o.id);
const VALID = new Set<string>(CARD_TYPES);

export const MIN_CARD_HAND_SIZE = 0;
export const MAX_CARD_HAND_SIZE = 6;
export const CARD_HAND_SIZES = [0, 3, 6] as const;

export function isCardCommand(type: string): type is CardType {
  return VALID.has(type);
}

export function cardLabel(type: string): string {
  return CARD_OPTIONS.find((o) => o.id === type)?.label ?? type;
}

export function cardShortLabel(type: string): string {
  return CARD_OPTIONS.find((o) => o.id === type)?.short ?? type;
}

/**
 * Hand size from a stored setting / battle. Missing or invalid
 * means cards off (0): legacy games never gain cards mid-match,
 * and only creation paths apply the default of 3.
 */
export function normalizeCardHandSize(input: unknown): number {
  const n = typeof input === "string" ? Number(input) : input;
  if (typeof n !== "number" || !Number.isInteger(n)) return 0;
  if (n === 0) return 0;
  // Legacy 1-5 hands snap to the nearest supported 3/6 layout.
  if (n >= 1 && n <= 3) return 3;
  if (n >= 4 && n <= MAX_CARD_HAND_SIZE) return 6;
  return 0;
}

/** Display form for Game Info / setup lines. */
export function cardHandLabel(input: unknown): string {
  const size = normalizeCardHandSize(input);
  return size === 0 ? "Off" : `${size} card${size === 1 ? "" : "s"} (private)`;
}

let dealCounter = 0;

/** Deal `size` fresh cards. `rng` is injectable for tests. */
function dealCards(count: number, rng: () => number): HandCard[] {
  const hand: HandCard[] = [];
  for (let i = 0; i < count; i++) {
    const totalWeight = CARD_OPTIONS.reduce((sum, o) => sum + o.weight, 0);
    let roll = rng() * totalWeight;
    let type = CARD_OPTIONS[CARD_OPTIONS.length - 1].id;
    for (const option of CARD_OPTIONS) {
      roll -= option.weight;
      if (roll < 0) { type = option.id; break; }
    }
    dealCounter += 1;
    hand.push({
      id: `card-${Date.now().toString(36)}-${dealCounter.toString(36)}-${Math.floor(rng() * 1e9).toString(36)}`,
      type,
    });
  }
  return hand;
}

export function dealHand(size: number, rng: () => number = Math.random): HandCard[] {
  return dealCards(normalizeCardHandSize(size), rng);
}

/** Valid cards from an untrusted stored hand (drops malformed entries). */
export function cleanHand(input: unknown): HandCard[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const hand: HandCard[] = [];
  for (const entry of input) {
    const id = typeof entry?.id === "string" ? entry.id : "";
    const type = typeof entry?.type === "string" ? entry.type : "";
    if (!id || seen.has(id) || !isCardCommand(type)) continue;
    seen.add(id);
    hand.push({ id, type });
    if (hand.length >= MAX_CARD_HAND_SIZE) break;
  }
  return hand;
}

/**
 * Top a hand back up to the configured size (after a use/trash, or
 * to deal a seat that has none). Hands above the size are trimmed;
 * size 0 always returns an empty hand.
 */
export function refillHand(
  hand: HandCard[] | undefined,
  size: number,
  rng: () => number = Math.random
): HandCard[] {
  const target = normalizeCardHandSize(size);
  if (target === 0) return [];
  const kept = cleanHand(hand).slice(0, target);
  if (kept.length >= target) return kept;
  return [...kept, ...dealCards(target - kept.length, rng)];
}

/**
 * Public view of a robot: hand types removed, count kept. Use for
 * every robot that is not the requesting player, and for every
 * playback snapshot / history frame (even the owner's: a snapshot
 * must never reveal a hand that is still private next turn).
 */
export function publicRobot<T extends Record<string, any>>(robot: T): T {
  if (!robot || typeof robot !== "object") return robot;
  const { cardHand, ...rest } = robot as Record<string, any>;
  const count = Array.isArray(cardHand)
    ? cleanHand(cardHand).length
    : typeof robot.cardCount === "number"
      ? robot.cardCount
      : undefined;
  return {
    ...rest,
    ...(count !== undefined ? { cardCount: count } : {}),
  } as T;
}

/** Strip hands from every robot in an execution log / history. */
export function redactExecutionLog<T>(log: T): T {
  if (!Array.isArray(log)) return log;
  return log.map((frame: any) =>
    frame && Array.isArray(frame.robots)
      ? { ...frame, robots: frame.robots.map((r: any) => publicRobot(r)) }
      : frame
  ) as T;
}

/** Redact a whole history array ({turnNumber, executionLog, movesData}). */
export function redactHistory<T>(history: T): T {
  if (!Array.isArray(history)) return history;
  return history.map((turn: any) =>
    turn && typeof turn === "object"
      ? { ...turn, executionLog: redactExecutionLog(turn.executionLog) }
      : turn
  ) as T;
}

/**
 * Parse a stored program: legacy rows are a bare command array;
 * current rows are a {commands, cardTrashId} envelope. Anything
 * malformed parses to an empty program (auto-STAY equivalent).
 */
export function parseProgramSubmission(input: unknown): ProgramSubmission {
  const value = typeof input === "string" ? safeParse(input) : input;
  if (Array.isArray(value)) return { commands: value as Command[] };
  if (value && typeof value === "object") {
    const commands = Array.isArray((value as any).commands)
      ? ((value as any).commands as Command[])
      : [];
    const cardTrashId =
      typeof (value as any).cardTrashId === "string" && (value as any).cardTrashId
        ? (value as any).cardTrashId
        : null;
    return { commands, cardTrashId };
  }
  return { commands: [] };
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Validate one player's card action for a turn against their real
 * hand. Returns an error message, or null when legal. This is the
 * server-side gate; executeTurn re-checks so a forged program can
 * never play a card that is not in queue.
 */
export function validateCardAction(args: {
  cardHandSize: unknown;
  hand: HandCard[] | undefined;
  commands: Command[];
  cardTrashId?: string | null;
}): string | null {
  const size = normalizeCardHandSize(args.cardHandSize);
  const cardCommands = (args.commands ?? []).filter((c) => c && isCardCommand(c.type));
  const trashId = args.cardTrashId || null;
  if (size === 0) {
    if (cardCommands.length || trashId) {
      return "Cards are off in this game (card hand size 0).";
    }
    return null;
  }
  const hand = cleanHand(args.hand);
  const seenCardIds = new Set<string>();
  for (const cmd of cardCommands) {
    if (!cmd.cardId || seenCardIds.has(cmd.cardId)) {
      return "Each card can be played only once per turn.";
    }
    seenCardIds.add(cmd.cardId);
    const card = hand.find((c) => c.id === cmd.cardId);
    if (!card) return "That card is not in your hand.";
    if (card.type !== cmd.type) return `Card is ${cardLabel(card.type)}, not ${cardLabel(cmd.type)}.`;
  }
  if (trashId && seenCardIds.has(trashId)) {
    return "A card cannot be both played and trashed in the same turn.";
  }
  if (trashId && !hand.some((c) => c.id === trashId)) {
    return "That card is not in your hand, so it cannot be trashed.";
  }
  return null;
}
