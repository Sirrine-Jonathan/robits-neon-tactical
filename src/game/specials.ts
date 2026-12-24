import { CommandType, SpecialMove } from "../types";

/**
 * Special moves: five exist, the host picks any count from none to
 * all five per game (setup UI), so a game has four to nine actions:
 * forward, left, right, stay, plus the chosen specials. Legacy games
 * without the setting default to all five specials everywhere this is
 * read; an explicitly empty selection means no specials.
 */
export const SPECIAL_MOVE_OPTIONS: {
  id: SpecialMove;
  label: string;
  desc: string;
}[] = [
  {
    id: CommandType.SHOOT,
    label: "Shoot",
    desc: "Fire a bullet straight ahead. It enters the next tile now, then advances one tile each following round until it hits a robit or leaves the board. A hit robit loses 1 coin only and is never pushed; a shield blocks the coin loss. A bullet that runs into another bullet pushes it, and any contiguous chain, one tile in its direction; pushed bullets keep their own direction, and a wall or the edge behind the chain stops the chain.",
  },
  {
    id: CommandType.SHIELD,
    label: "Shield",
    desc: "Shield up for the rest of this turn. Blocks one hit, then drops.",
  },
  {
    id: CommandType.MINE,
    label: "Mine",
    desc: "Place a hidden mine on your tile (not on a coin spawner). Only you see its marker; placement shows during execution, then it hides, and an explosion reveals it. Inactive while you stand on it, it arms when you leave and then triggers on the next robit to land there, including you, for 1 coin.",
  },
  {
    id: CommandType.LASER,
    label: "Laser",
    desc: "Instant beam straight ahead across the whole board. Every robit in the line loses 1 coin.",
  },
  {
    id: CommandType.BLAST,
    label: "Blast",
    desc: "Shock all 8 tiles around you. Robits hit lose one programmable slot next turn.",
  },
];

export const DEFAULT_SPECIAL_MOVES: SpecialMove[] = [
  CommandType.SHOOT,
  CommandType.SHIELD,
  CommandType.BLAST,
  CommandType.MINE,
  CommandType.LASER,
];

const VALID = new Set<string>(SPECIAL_MOVE_OPTIONS.map((o) => o.id));

/**
 * Any count (0-5) of distinct valid specials. Missing input
 * (undefined/null, i.e. a legacy game or no query param) defaults to
 * all five specials; an explicit empty array or empty string is a host
 * who chose no specials and stays empty.
 */
export function normalizeSpecialMoves(input: unknown): SpecialMove[] {
  if (input === undefined || input === null) return [...DEFAULT_SPECIAL_MOVES];
  const list = Array.isArray(input)
    ? input
    : typeof input === "string"
      ? input.split(",")
      : [];
  return [...new Set(list.map((v) => String(v).trim().toUpperCase()))]
    .filter((v) => VALID.has(v)) as SpecialMove[];
}

/** Display form: "Shoot + Shield", or "None" for no specials. */
export function specialMovesLabel(input: unknown): string {
  const moves = normalizeSpecialMoves(input);
  return moves.length ? moves.map(specialMoveLabel).join(" + ") : "None";
}

export function specialMoveLabel(move: string): string {
  return SPECIAL_MOVE_OPTIONS.find((o) => o.id === move)?.label ?? move;
}

export function isSpecialMove(type: string): type is SpecialMove {
  return VALID.has(type);
}

/** Programmable slots for a robot this turn (blast drain applied). */
export function commandLimitFor(
  robot: { drainedSlots?: number } | null | undefined,
  maxCommands: number
): number {
  const drained = Math.max(0, Math.min(maxCommands - 1, robot?.drainedSlots ?? 0));
  return maxCommands - drained;
}
