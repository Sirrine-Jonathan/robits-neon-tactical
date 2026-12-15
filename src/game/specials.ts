import { CommandType, SpecialMove } from "../types";

/**
 * Special moves: five exist, the host picks exactly two per game
 * (setup UI), so every game has six actions: forward, left, right,
 * stay, plus the two chosen specials. Legacy games without the
 * setting default to Shoot + Shield everywhere this is read.
 */
export const SPECIAL_MOVE_OPTIONS: {
  id: SpecialMove;
  label: string;
  desc: string;
}[] = [
  {
    id: CommandType.SHOOT,
    label: "Shoot",
    desc: "Fire a bullet straight ahead. It enters the next tile now, then advances one tile each following round until it hits a robit (loses 1 coin) or leaves the board.",
  },
  {
    id: CommandType.SHIELD,
    label: "Shield",
    desc: "Shield up for the rest of this turn. Blocks one hit, then drops.",
  },
  {
    id: CommandType.MINE,
    label: "Mine",
    desc: "Place a mine on your tile (not on a coin spawner). The next other robit to land there loses 1 coin and the mine is spent.",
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
];

const VALID = new Set<string>(SPECIAL_MOVE_OPTIONS.map((o) => o.id));

/** Exactly two distinct valid specials, else the default pair. */
export function normalizeSpecialMoves(input: unknown): SpecialMove[] {
  const list = Array.isArray(input)
    ? input
    : typeof input === "string"
      ? input.split(",")
      : [];
  const picked = [...new Set(list.map((v) => String(v).trim().toUpperCase()))]
    .filter((v) => VALID.has(v)) as SpecialMove[];
  return picked.length === 2 ? picked : [...DEFAULT_SPECIAL_MOVES];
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
