import { CommandType, SpecialMove } from "../types";

/**
 * Special moves: three exist, the host picks exactly two per game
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
    desc: "Fire straight ahead across the whole board. Every robit hit loses 1 coin.",
  },
  {
    id: CommandType.SHIELD,
    label: "Shield",
    desc: "Shield up for the rest of this turn. Blocks one hit, then drops.",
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
