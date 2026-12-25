import { CommandType, SpecialMove } from "../types";

/**
 * Constant moves, in palette order: Left, Forward, Right, Stay,
 * Laser. Backward, Shoot, Shield, Blast, and Mine are cards now
 * (per-card setup toggles). The stored `specialMoves` field is
 * legacy: it normalizes to ["LASER"] for new games, and a legacy
 * selection is translated into enabled cards by
 * resolveEnabledCards in cards.ts. SPECIAL_MOVE_OPTIONS keeps the
 * effect descriptions for Intel/docs.
 */
export const CONSTANT_MOVES: CommandType[] = [
  CommandType.TURN_LEFT,
  CommandType.MOVE_FORWARD,
  CommandType.TURN_RIGHT,
  CommandType.STAY,
  CommandType.LASER,
];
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

export const DEFAULT_SPECIAL_MOVES: SpecialMove[] = [CommandType.LASER];

const VALID = new Set<string>(SPECIAL_MOVE_OPTIONS.map((o) => o.id));

/**
 * Laser is a constant move in every game now, so the legacy field
 * always normalizes to ["LASER"] regardless of the stored legacy
 * selection. (The legacy selection still matters once, when
 * resolveEnabledCards translates it into card toggles.)
 */
export function normalizeSpecialMoves(_input?: unknown): SpecialMove[] {
  return [...DEFAULT_SPECIAL_MOVES];
}

/** Display form for the constant special. */
export function specialMovesLabel(_input?: unknown): string {
  return "Left, Forward, Right, Stay, Laser";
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
