import { CardType, Command, CommandType, HandCard, ProgramSubmission } from "../types";

/**
 * Cards: a private hand of cards dealt to every player (movement, Backward, Shoot, Shield, Blast, Mine, Laser, Magnet Pull).
 * Warp Alpha/Beta/Gamma cards are disabled for release (not ready):
 * they stay defined for legacy labels/execution, but normalizeEnabledCards
 * always strips them, so they are never offered, dealt, or playable.
 * Legacy hands drop them and refill; already-placed endpoints still work.
 * Host configures hand size 0, 3, or 6 (default 3). Only owner sees types;
 * opponents see cardCount. Per turn play any number of cards, each
 * taking one of your register slots, and/or trash one. Used/trashed cards refill after the turn. Bots use own
 * hand only. Forward 3 is removed: defined for legacy labels/execution,
 * always stripped by normalizeEnabledCards, never offered or dealt.
 */

export const CARD_OPTIONS: { id: CardType; label: string; short: string; desc: string; weight: number }[] = [
  {
    id: CommandType.CARD_DOUBLE_FORWARD,
    label: "Double Forward",
    short: "2× Forward",
    desc: "move forward two tiles, one tile at a time (coins and hazards resolve on each tile).", weight: 18,
  },
  {
    id: CommandType.CARD_U_TURN,
    label: "U-Turn",
    short: "U-Turn",
    desc: "turn 180 degrees.", weight: 18,
  },
  {
    id: CommandType.CARD_SIDESTEP_LEFT,
    label: "Sidestep Left",
    short: "Step Left",
    desc: "move one tile to your left without turning. Your facing does not change.", weight: 18,
  },
  {
    id: CommandType.CARD_SIDESTEP_RIGHT,
    label: "Sidestep Right",
    short: "Step Right",
    desc: "move one tile to your right without turning. Your facing does not change.", weight: 18,
  },
  {
    id: CommandType.CARD_MAGNET_PULL,
    label: "Magnet Pull",
    short: "Magnet Pull",
    desc: "pull every coin next to you (including diagonals) into your tile and collect them.",
    weight: 10,
  },
  {
    id: CommandType.CARD_WARP_ALPHA,
    label: "Warp Alpha",
    short: "Warp Alpha",
    desc: "place a Warp Alpha endpoint on your tile, only if it is empty (apart from you: no wall, hazard, coin, bullet, other robot, or existing warp; otherwise the card returns to hand). It stays inert until the second Warp Alpha endpoint is placed; then the pair teleports. Two copies per deck, never reshuffled.",
    weight: 4.34,
  },
  {
    id: CommandType.CARD_WARP_BETA,
    label: "Warp Beta",
    short: "Warp Beta",
    desc: "place a Warp Beta endpoint on your tile, only if it is empty (apart from you: no wall, hazard, coin, bullet, other robot, or existing warp; otherwise the card returns to hand). It stays inert until the second Warp Beta endpoint is placed; then the pair teleports. Two copies per deck, never reshuffled.",
    weight: 4.33,
  },
  {
    id: CommandType.CARD_WARP_GAMMA,
    label: "Warp Gamma",
    short: "Warp Gamma",
    desc: "place a Warp Gamma endpoint on your tile, only if it is empty (apart from you: no wall, hazard, coin, bullet, other robot, or existing warp; otherwise the card returns to hand). It stays inert until the second Warp Gamma endpoint is placed; then the pair teleports. Two copies per deck, never reshuffled.",
    weight: 4.33,
  },
  {
    id: CommandType.CARD_BACKWARD,
    label: "Backward",
    short: "Backward",
    desc: "move one tile backward without turning. Your facing does not change.", weight: 14,
  },
  {
    id: CommandType.CARD_SHOOT,
    label: "Shoot",
    short: "Shoot",
    desc: "fire a bullet straight ahead. It enters the next tile now, then advances one tile each following round until it hits a robit or leaves the board.", weight: 12,
  },
  {
    id: CommandType.CARD_SHIELD,
    label: "Shield",
    short: "Shield",
    desc: "shield up for the rest of this turn. Blocks one hit, then drops.", weight: 12,
  },
  {
    id: CommandType.CARD_BLAST,
    label: "Blast",
    short: "Blast",
    desc: "shock all 8 tiles around you. Robits hit lose one programmable slot next turn.", weight: 8,
  },
  {
    id: CommandType.CARD_MINE,
    label: "Mine",
    short: "Mine",
    desc: "place a hidden mine on your tile (not on a coin spawner). Only you see its marker; it arms when you leave and triggers on the next robit to land there, including you, for 1 coin.", weight: 8,
  },
  {
    id: CommandType.CARD_LASER,
    label: "Laser",
    short: "Laser",
    desc: "instant beam straight ahead until a wall stops it. Every robit in the line loses 1 coin; a shield blocks the coin loss.", weight: 8,
  },
  {
    id: CommandType.CARD_FORWARD_3,
    label: "Forward 3",
    short: "3× Forward",
    desc: "Rare. move forward three tiles, one tile at a time (coins and hazards resolve on each tile).", weight: 5,
  },
];

export const CARD_TYPES = CARD_OPTIONS.map((o) => o.id);
/** Card types disabled for release: defined for legacy safety, never enabled. */
export const DISABLED_CARD_TYPES: CardType[] = [
  CommandType.CARD_FORWARD_3,
  CommandType.CARD_WARP_ALPHA,
  CommandType.CARD_WARP_BETA,
  CommandType.CARD_WARP_GAMMA,
];
/** Card types that may be offered/dealt/played right now. */
export const ENABLED_CARD_TYPES = CARD_TYPES.filter(
  (type) => !DISABLED_CARD_TYPES.includes(type)
);
const VALID = new Set<string>(CARD_TYPES);

/** Named warp-pair cards: exactly two copies of each in a deck. */
export const WARP_PAIR_CARDS: Record<string, string> = {
  CARD_WARP_ALPHA: "alpha",
  CARD_WARP_BETA: "beta",
  CARD_WARP_GAMMA: "gamma",
};
export function warpPairIdForCard(type: string): string | null {
  return WARP_PAIR_CARDS[type] ?? null;
}
export interface CardDeckState {
  /** Pair ids used up; those cards never reshuffle back in. */
  spentWarpPairs?: string[];
  /** Endpoints already placed, by pair id. */
  placedWarpEndpoints?: Record<string, number>;
}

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
 * Enabled card types for a game. Missing/null means all currently
 * enabled cards (legacy games); an explicit list, including empty,
 * is honored. Disabled types (Forward 3, Warp cards) are always stripped, even
 * when a legacy game or client explicitly lists them.
 * Accepts arrays and comma-separated strings (query params).
 */
export function normalizeEnabledCards(input: unknown): CardType[] {
  if (input === undefined || input === null) return [...ENABLED_CARD_TYPES];
  const list = Array.isArray(input)
    ? input
    : typeof input === "string"
      ? (input.trim() === "" ? [] : input.split(","))
      : [];
  const picked = new Set(
    list.map((v) => (typeof v === "string" ? v.trim().toUpperCase() : ""))
  );
  return ENABLED_CARD_TYPES.filter((type) => picked.has(type));
}

const LEGACY_SPECIAL_TO_CARD: Record<string, CardType> = {
  SHOOT: CommandType.CARD_SHOOT,
  SHIELD: CommandType.CARD_SHIELD,
  BLAST: CommandType.CARD_BLAST,
  MINE: CommandType.CARD_MINE,
  LASER: CommandType.CARD_LASER,
};
const PRE_CONVERSION_CARD_TYPES: CardType[] = [
  CommandType.CARD_DOUBLE_FORWARD, CommandType.CARD_U_TURN,
  CommandType.CARD_SIDESTEP_LEFT, CommandType.CARD_SIDESTEP_RIGHT,
  CommandType.CARD_MAGNET_PULL,
];

/**
 * Enabled cards for a game that may predate the card conversions.
 * Backward, Shoot, Shield, Blast, Mine, and Laser are cards now;
 * the only constants are Left, Forward, Right, and Stay.
 *
 * Stored shapes, oldest first:
 * - Legacy `specialMoves` selection (any of SHOOT/SHIELD/BLAST/
 *   MINE/LASER, possibly empty) with no card list: each chosen
 *   special becomes its card, unioned with the pre-conversion
 *   movement cards. Backward was a constant then, so legacy games
 *   gain the Backward card. Laser was a chosen special, so it
 *   becomes a card only when it was selected.
 * - Laser-constant era: specialMoves ["LASER"] plus an explicit
 *   enabledCards list (the 10 then-current cards). Laser was
 *   available to everyone every turn, so those games gain the
 *   Laser card on top of their stored toggles.
 * - Current: specialMoves [] plus an explicit enabledCards list
 *   (11 cards by default). Toggles are honored exactly, including
 *   a host disabling Laser or every card.
 */
export function resolveEnabledCards(enabledCards: unknown, specialMoves: unknown): CardType[] {
  if (specialMoves === undefined || specialMoves === null) {
    return normalizeEnabledCards(enabledCards);
  }
  const list = Array.isArray(specialMoves)
    ? specialMoves
    : typeof specialMoves === "string"
      ? (specialMoves.trim() === "" ? [] : specialMoves.split(","))
      : [];
  const picked = list.map((v) => String(v).trim().toUpperCase());
  const hasCardList = enabledCards !== undefined && enabledCards !== null;
  // Current format: explicit toggles, no legacy specials.
  if (picked.length === 0 && hasCardList) {
    return normalizeEnabledCards(enabledCards);
  }
  // Laser-constant era: Laser joins the stored toggles as a card.
  if (picked.length === 1 && picked[0] === "LASER" && hasCardList) {
    return normalizeEnabledCards([...normalizeEnabledCards(enabledCards), CommandType.CARD_LASER]);
  }
  const base = hasCardList
    ? normalizeEnabledCards(enabledCards)
    : [...PRE_CONVERSION_CARD_TYPES];
  const converted = picked
    .map((v) => LEGACY_SPECIAL_TO_CARD[v])
    .filter((v): v is CardType => !!v);
  return normalizeEnabledCards([...base, CommandType.CARD_BACKWARD, ...converted]);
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
export function cardHandLabel(input: unknown, enabledCards?: unknown): string {
  const size = normalizeCardHandSize(input);
  if (size === 0) return "Off";
  const enabled = normalizeEnabledCards(enabledCards);
  const base = `${size} card${size === 1 ? "" : "s"} (private)`;
  return enabled.length === ENABLED_CARD_TYPES.length
    ? base
    : `${base}; ${enabled.length ? enabled.map(cardLabel).join(", ") : "no card types enabled"}`;
}

let dealCounter = 0;

/** Deal `size` fresh cards. `rng` is injectable for tests. */
function dealCards(
  count: number,
  rng: () => number,
  enabledCards?: unknown,
  deckState: CardDeckState = {},
  existingHand: HandCard[] = []
): HandCard[] {
  const hand: HandCard[] = [];
  for (let i = 0; i < count; i++) {
    const options = CARD_OPTIONS.filter((o) => {
      if (!normalizeEnabledCards(enabledCards).includes(o.id)) return false;
      const pairId = warpPairIdForCard(o.id);
      if (!pairId) return true;
      if ((deckState.spentWarpPairs ?? []).includes(pairId)) return false;
      const inHand = [...existingHand, ...hand].filter((c) => c.type === o.id).length;
      const placed = deckState.placedWarpEndpoints?.[pairId] ?? 0;
      return inHand + placed < 2;
    });
    if (!options.length) break;
    const totalWeight = options.reduce((sum, o) => sum + o.weight, 0);
    let roll = rng() * totalWeight;
    let type = options[options.length - 1].id;
    for (const option of options) {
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

export function dealHand(
  size: number,
  rng: () => number = Math.random,
  enabledCards?: unknown
): HandCard[] {
  return dealCards(normalizeCardHandSize(size), rng, enabledCards);
}

/** Valid cards from an untrusted stored hand (drops malformed entries). */
export function cleanHand(input: unknown, enabledCards?: unknown): HandCard[] {
  const enabled = new Set(normalizeEnabledCards(enabledCards));
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const hand: HandCard[] = [];
  for (const entry of input) {
    const id = typeof entry?.id === "string" ? entry.id : "";
    const type = typeof entry?.type === "string" ? entry.type : "";
    if (!id || seen.has(id) || !isCardCommand(type) || !enabled.has(type)) continue;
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
  rng: () => number = Math.random,
  enabledCards?: unknown,
  deckState: CardDeckState = {}
): HandCard[] {
  const target = normalizeCardHandSize(size);
  if (target === 0 || normalizeEnabledCards(enabledCards).length === 0) return [];
  const kept = cleanHand(hand, enabledCards).slice(0, target);
  if (kept.length >= target) return kept;
  return [...kept, ...dealCards(target - kept.length, rng, enabledCards, deckState, kept)];
}

/**
 * Public view of a robot: hand types removed, count kept. Use for
 * every robot that is not the requesting player, and for every
 * playback snapshot / history frame (even the owner's: a snapshot
 * must never reveal a hand that is still private next turn).
 */
export function publicRobot<T extends Record<string, any>>(robot: T): T {
  if (!robot || typeof robot !== "object") return robot;
  const { cardHand, spentWarpPairs, ...rest } = robot as Record<string, any>;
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
  enabledCards?: unknown;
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
  const hand = cleanHand(args.hand, args.enabledCards);
  const seenCardIds = new Set<string>();
  for (const cmd of cardCommands) {
    if (!cmd.cardId || seenCardIds.has(cmd.cardId)) {
      return "Each card can be played only once per turn.";
    }
    seenCardIds.add(cmd.cardId);
    if (!normalizeEnabledCards(args.enabledCards).includes(cmd.type as CardType)) {
      return `${cardLabel(cmd.type)} is disabled in this game.`;
    }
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
