import type { ExecutionPhase, SnapshotCallback } from "./rules";
import { Command, CommandType, Position, RobotState, Hazard } from '../types';
import { PLAYER_COLORS, PLAYER_MAX_COMMANDS } from './constants';

export * from './constants';

// API Base URL for Netlify Functions
export const API_BASE_URL = '/.netlify/functions';

/** "1 coin" / "2 coins" — never "1 coins". */
export const coinLabel = (coins: number): string =>
  `${coins} coin${coins === 1 ? "" : "s"}`;

export const isSamePos = (p1: Position, p2: Position) => p1.x === p2.x && p1.y === p2.y;

export const fillCommandQueue = (commands: Command[], maxCommands = PLAYER_MAX_COMMANDS): Command[] => [
  ...commands,
  ...Array.from({ length: Math.max(0, maxCommands - commands.length) }, () => ({
    id: Math.random().toString(36),
    type: CommandType.STAY,
  })),
];

export const getColorHex = (colorName: string) => {
  const color = PLAYER_COLORS.find((c) => c.name === colorName);
  return color ? color.hex : colorName;
};

/**
 * Helper to collect coins at the robot's current position.
 * Returns true if a coin was collected.
 */
export function collectCoin(
  robot: RobotState,
  coins: Position[],
  hazards: Hazard[],
  onSnapshot: SnapshotCallback,
  phase?: ExecutionPhase
): boolean {
  const coinIdx = coins.findIndex((c) => isSamePos(c, robot.position));
  if (coinIdx !== -1) {
    robot.coins += 1;
    coins.splice(coinIdx, 1);
    onSnapshot(`Collected Coin`, robot.id, "COIN", phase);

    // If coin was on a spawner, set spawner to wait for robot to leave
    const spawner = hazards.find(
      (h) => h.type === "COIN_SPAWNER" && isSamePos(h.pos, robot.position)
    );
    if (spawner) {
      spawner.waitingForClear = true;
    }
    return true;
  }
  return false;
}

/**
 * Checks if a robot has vacated a coin spawner tile, allowing it to resume spawning.
 */
export function checkSpawnerVacated(
  pos: Position,
  hazards: Hazard[],
  allRobots: RobotState[],
  turnCount: number
) {
  const spawner = hazards.find(
    (h) => h.type === "COIN_SPAWNER" && isSamePos(h.pos, pos)
  );
  if (spawner && spawner.waitingForClear) {
    const isOccupied = allRobots.some((r) => isSamePos(r.position, pos));
    if (!isOccupied) {
      spawner.waitingForClear = false;
      spawner.nextSpawnTurn = turnCount + (spawner.interval || 0);
    }
  }
}
