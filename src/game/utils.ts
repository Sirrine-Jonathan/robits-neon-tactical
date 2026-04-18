import { RobotState, Hazard, Position } from "../../types";
import { isSamePos } from "../../constants";

/**
 * Interface for Snapshot logic to avoid tying rules to a specific log implementation.
 */
export type SnapshotCallback = (
  reason: string,
  activePlayerId?: string,
  commandType?: string
) => void;

/**
 * Helper to collect coins at the robot's current position.
 * Returns true if a coin was collected.
 */
export function collectCoin(
  robot: RobotState,
  coins: Position[],
  hazards: Hazard[],
  onSnapshot: SnapshotCallback
): boolean {
  const coinIdx = coins.findIndex((c) => isSamePos(c, robot.position));
  if (coinIdx !== -1) {
    robot.coins += 1;
    coins.splice(coinIdx, 1);
    onSnapshot(`Collected Coin`, robot.id, "COIN");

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
