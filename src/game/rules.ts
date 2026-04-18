// src/game/rules.ts
import { RobotState, Direction, Hazard, Position } from "../../types";
import { DIRECTIONS, isSamePos, GRID_SIZE } from "../../constants";
import { collectCoin, checkSpawnerVacated, SnapshotCallback } from "./utils";

export { SnapshotCallback };

/**
 * Basic collision check.
 */
export function isOccupiedByAnother(
  pos: Position,
  currentRobotId: string,
  allRobots: RobotState[]
) {
  return allRobots.some(
    (r) => r.id !== currentRobotId && isSamePos(r.position, pos)
  );
}

/**
 * The core movement and instant-hazard resolution loop.
 */
export function processRobotMove(
  robot: RobotState,
  targetPos: Position,
  gameState: {
    walls: Position[];
    hazards: Hazard[];
    allRobots: RobotState[];
    coins: Position[];
    isTest?: boolean;
    turnCount: number;
  },
  onSnapshot: SnapshotCallback
): { success: boolean } {
  console.log(
    `[RULES] processRobotMove START for ${robot.id} (${robot.name}). Current: ${robot.position.x},${robot.position.y}. Target: ${targetPos.x},${targetPos.y}. SkipFlag: ${robot.skipCommandFlag}`
  );
  if (robot.skipCommandFlag) {
    console.log(
      `[RULES] Skipping move for robot ${robot.id} at ${robot.position.x},${robot.position.y}`
    );
    robot.skipCommandFlag = false;
    onSnapshot(`Skipped`, robot.id, "SKIP");
    return { success: true };
  }

  const { walls, hazards, allRobots, coins, isTest, turnCount } = gameState;
  const nextPos = { ...targetPos };

  // 1. Initial Collision & Wall Check
  const isWall = walls.some((w) => isSamePos(w, nextPos));
  const isOccupied = isOccupiedByAnother(nextPos, robot.id, allRobots);
  const inBounds =
    nextPos.x >= 0 &&
    nextPos.x < GRID_SIZE &&
    nextPos.y >= 0 &&
    nextPos.y < GRID_SIZE;

  if (!inBounds || isWall || isOccupied) {
    console.log(
      `[RULES] Move BLOCKED for ${robot.name}: target ${nextPos.x},${nextPos.y}. InBounds: ${inBounds}, Wall: ${isWall}, Occupied: ${isOccupied}`
    );
    return { success: false };
  }

  const prevPos = { ...robot.position };
  robot.position = nextPos;
  console.log(
    `[RULES] ${robot.name} moved to ${robot.position.x},${robot.position.y}`
  );
  onSnapshot(
    `Moved to ${robot.position.x},${robot.position.y}`,
    robot.id,
    "MOVE"
  );

  checkSpawnerVacated(prevPos, hazards, allRobots, turnCount);

  // Initial Move Collection
  collectCoin(robot, coins, hazards, onSnapshot);

  let moveDir: Direction | undefined;
  const dx = nextPos.x - prevPos.x;
  const dy = nextPos.y - prevPos.y;
  if (dx === 1 && dy === 0) moveDir = Direction.EAST;
  else if (dx === -1 && dy === 0) moveDir = Direction.WEST;
  else if (dy === 1 && dx === 0) moveDir = Direction.SOUTH;
  else if (dy === -1 && dx === 0) moveDir = Direction.NORTH;

  resolveInstantHazards(robot, gameState, onSnapshot, moveDir);

  // 4. Instant Shock
  const shock = hazards.find(
    (h) => isSamePos(h.pos, robot.position) && h.type === "SHOCK"
  );
  if (shock) {
    robot.skipCommandFlag = true;
    onSnapshot(`System Shock`, robot.id, "SHOCK");
  }

  return { success: true };
}

/**
 * Recursively resolves instant hazards (Conveyors, Slicks, Warps, Instant Rotators).
 */
export function resolveInstantHazards(
  robot: RobotState,
  gameState: {
    walls: Position[];
    hazards: Hazard[];
    allRobots: RobotState[];
    coins: Position[];
    isTest?: boolean;
    turnCount: number;
  },
  onSnapshot: SnapshotCallback,
  incomingDirection?: Direction
) {
  const { walls, hazards, allRobots, coins, isTest, turnCount } = gameState;

  let currentMomentum = incomingDirection;
  let loopCount = 0;
  while (loopCount < GRID_SIZE * 2) {
    let changedStateThisIteration = false; // Tracks state changes within this iteration of the while loop

    const instantHazardsOnTile = hazards.filter(
      (h) =>
        isSamePos(h.pos, robot.position) &&
        (h.type === "CONVEYOR" ||
          h.type === "EXPRESS_CONVEYOR" ||
          h.type === "SLICK" ||
          h.type === "WARP" ||
          h.type === "INSTANT_ROTATOR_CW" ||
          h.type === "INSTANT_ROTATOR_CCW")
    );

    if (instantHazardsOnTile.length === 0) break; // No instant hazards on current tile, break out

    for (const hazard of instantHazardsOnTile) {
      if (hazard.type === "CONVEYOR" || hazard.type === "EXPRESS_CONVEYOR") {
        const currentDir = hazard.dir!;
        let distanceToMove = hazard.type === "EXPRESS_CONVEYOR" ? 2 : 1;

        // LOOK AHEAD FIX: Check the IMMEDIATELY adjacent tile (T1) for interactions.
        const t1Pos = {
          x: robot.position.x + DIRECTIONS[currentDir].dx,
          y: robot.position.y + DIRECTIONS[currentDir].dy,
        };
        const t1Hazard = hazards.find((h) => isSamePos(h.pos, t1Pos));

        if (
          t1Hazard &&
          (t1Hazard.type === "CONVEYOR" || t1Hazard.type === "EXPRESS_CONVEYOR")
        ) {
          if (t1Hazard.dir === currentDir) {
            distanceToMove = 1 + (t1Hazard.type === "EXPRESS_CONVEYOR" ? 2 : 1);
          } else if ((t1Hazard.dir! + 2) % 4 === currentDir) {
            distanceToMove = Math.max(
              0,
              distanceToMove - (t1Hazard.type === "EXPRESS_CONVEYOR" ? 2 : 1)
            );
          } else {
            distanceToMove = 1;
            // This logic allows other hazards on the tile to potentially affect the robot.
          }
        }

        for (let i = 0; i < distanceToMove; i++) {
          const originalPos = { ...robot.position };
          const delta = DIRECTIONS[currentDir];
          const cTarget = {
            x: robot.position.x + delta.dx,
            y: robot.position.y + delta.dy,
          };
          if (
            cTarget.x >= 0 &&
            cTarget.x < GRID_SIZE &&
            cTarget.y >= 0 &&
            cTarget.y < GRID_SIZE &&
            !walls.some((w) => isSamePos(w, cTarget)) &&
            !isOccupiedByAnother(cTarget, robot.id, allRobots)
          ) {
            robot.position = cTarget;
            changedStateThisIteration = true;
            onSnapshot(`Conveyor Slide`, robot.id, "CONVEYOR");
            checkSpawnerVacated(originalPos, hazards, allRobots, turnCount);
            collectCoin(robot, coins, hazards, onSnapshot);
            currentMomentum = currentDir;
          } else {
            // If collision or wall, stop conveyor movement
            if (!isSamePos(originalPos, robot.position)) {
              // Only break the conveyor's movement sequence if some movement occurred
              // and then was blocked.
            }
            break; // Break out of this conveyor's for loop
          }
        }
      } else if (hazard.type === "SLICK") {
        const originalPos = { ...robot.position };
        // Use momentum if available, otherwise fallback to facing
        const slideDir =
          currentMomentum !== undefined ? currentMomentum : robot.facing;
        const delta = DIRECTIONS[slideDir];
        const sTarget = {
          x: robot.position.x + delta.dx,
          y: robot.position.y + delta.dy,
        };
        if (
          sTarget.x >= 0 &&
          sTarget.x < GRID_SIZE &&
          sTarget.y >= 0 &&
          sTarget.y < GRID_SIZE &&
          !walls.some((w) => isSamePos(w, sTarget)) &&
          !isOccupiedByAnother(sTarget, robot.id, allRobots)
        ) {
          robot.position = sTarget;
          changedStateThisIteration = true;
          onSnapshot(`Oil Slide`, robot.id, "SLICK");
          checkSpawnerVacated(originalPos, hazards, allRobots, turnCount);
          collectCoin(robot, coins, hazards, onSnapshot);
          currentMomentum = slideDir;
        }
      } else if (hazard.type === "WARP") {
        const availableWarps = hazards.filter(
          (h) =>
            h.type === "WARP" &&
            !isSamePos(h.pos, robot.position) &&
            !allRobots.some((r) => isSamePos(r.position, h.pos))
        );
        if (availableWarps.length > 0) {
          const destination = isTest
            ? availableWarps[0]
            : availableWarps[Math.floor(Math.random() * availableWarps.length)];
          const originalPos = { ...robot.position };
          robot.position = { ...destination.pos };
          onSnapshot(`Teleported`, robot.id, "WARP");
          checkSpawnerVacated(originalPos, hazards, allRobots, turnCount);
          collectCoin(robot, coins, hazards, onSnapshot);
          currentMomentum = undefined;
          if (!isSamePos(originalPos, robot.position)) {
            changedStateThisIteration = true;
            // After a warp, we consider this recursive instant hazard resolution complete.
            // The robot has warped; any new hazards at the destination will be processed
            // in subsequent game steps (e.g., next turn or next command).
            loopCount = GRID_SIZE * 2; // Force break out of the while loop
            break; // Break out of the 'for (const hazard of instantHazardsOnTile)' loop
          }
        }
      } else if (hazard.type === "INSTANT_ROTATOR_CW") {
        const originalFacing = robot.facing;
        robot.facing = (robot.facing + 1) % 4;
        // mark this false always, because letting it be true means that the same rotation
        // will take effect over and over
        changedStateThisIteration = false;
        if (originalFacing !== robot.facing) {
          onSnapshot(`Instant Rotate CW`, robot.id, "ROTATOR");
        }
        collectCoin(robot, coins, hazards, onSnapshot); // Check for coin after rotation (position didn't change, but facing did)
      } else if (hazard.type === "INSTANT_ROTATOR_CCW") {
        const originalFacing = robot.facing;
        robot.facing = (robot.facing + 3) % 4;
        // mark this false always, because letting it be true means that the same rotation
        // will take effect over and over
        changedStateThisIteration = false;
        if (originalFacing !== robot.facing) {
          onSnapshot(`Instant Rotate CCW`, robot.id, "ROTATOR");
        }
        collectCoin(robot, coins, hazards, onSnapshot); // Check for coin after rotation
      }
    } // End of for (const hazard of instantHazardsOnTile)

    if (!changedStateThisIteration) break; // If no state change after processing all hazards on tile, no more recursive effects
    loopCount++;
  }
}

/**
 * Resolves Magnet hazards.
 * Intended to be called at the end of a player's move sequence.
 */
export function resolveMagnets(
  gameState: {
    walls: Position[];
    hazards: Hazard[];
    allRobots: RobotState[];
    coins: Position[];
    isTest?: boolean;
    turnCount: number;
  },
  onSnapshot: SnapshotCallback
) {
  const { walls, hazards, allRobots, coins, turnCount } = gameState;
  const magnets = hazards.filter((h) => h.type === "MAGNET");

  magnets.forEach((magnet) => {
    allRobots.forEach((robot) => {
      const dx = magnet.pos.x - robot.position.x;
      const dy = magnet.pos.y - robot.position.y;
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && (dx !== 0 || dy !== 0)) {
        if (
          !allRobots.some((r) => isSamePos(r.position, magnet.pos)) &&
          !walls.some((w) => isSamePos(w, magnet.pos))
        ) {
          robot.position = { ...magnet.pos };
          onSnapshot(`Magnet Pull`, robot.id, "MAGNET");
          collectCoin(robot, coins, hazards, onSnapshot);
        }
      }
    });
  });
}

/**
 * Handles end-of-turn global and positional hazards.
 */
export function applyEndOfTurnRules(
  robots: RobotState[],
  gameState: {
    walls: Position[];
    hazards: Hazard[];
    turnCount: number;
    coins: Position[];
    isTest?: boolean;
  },
  onSnapshot: SnapshotCallback
) {
  const { walls, hazards, turnCount, coins, isTest } = gameState;
  console.log(
    `[RULES] applyEndOfTurnRules START for turn ${turnCount}. Robots: ${robots
      .map((r) => `${r.id}:${r.position.x},${r.position.y}`)
      .join(" | ")}`
  );

  // 0. Reset ephemeral status flags (e.g. Shock)
  for (const robot of robots) {
    if (robot.skipCommandFlag) {
      console.log(
        `[RULES] Resetting skipCommandFlag for ${robot.id} at end of turn.`
      );
      robot.skipCommandFlag = false;
    }
  }

  // 1. Pushers
  for (const robot of robots) {
    const h = hazards.find(
      (h) => isSamePos(h.pos, robot.position) && h.type === "PUSHER"
    );
    if (h) {
      const delta = DIRECTIONS[h.dir!];
      const pTarget = {
        x: robot.position.x + delta.dx,
        y: robot.position.y + delta.dy,
      };
      if (
        pTarget.x >= 0 &&
        pTarget.x < GRID_SIZE &&
        pTarget.y >= 0 &&
        pTarget.y < GRID_SIZE &&
        !walls.some((w) => isSamePos(w, pTarget)) &&
        !robots.some((r) => isSamePos(r.position, pTarget))
      ) {
        robot.position = pTarget;
        onSnapshot(`Environment: PUSHER`, robot.id, "PUSHER");
        collectCoin(robot, coins, hazards, onSnapshot);
        resolveInstantHazards(
          robot,
          { ...gameState, allRobots: robots },
          onSnapshot,
          h.dir // Pass pusher direction
        );
      }
    }
  }

  // 2. Rotators
  for (const robot of robots) {
    const h = hazards.find(
      (h) =>
        isSamePos(h.pos, robot.position) &&
        (h.type === "ROTATOR" ||
          h.type === "ROTATOR_CW" ||
          h.type === "ROTATOR_CCW")
    );
    if (h) {
      if (h.type === "ROTATOR_CW" || (h.type === "ROTATOR" && h.clockwise)) {
        robot.facing = (robot.facing + 1) % 4;
      } else {
        robot.facing = (robot.facing + 3) % 4;
      }
      onSnapshot(`Environment: ROTATOR`, robot.id, "ROTATOR");
    }
  }

  // 3. Scramblers
  for (const robot of robots) {
    const h = hazards.find(
      (h) => isSamePos(h.pos, robot.position) && h.type === "SCRAMBLER"
    );
    if (h) {
      robot.facing = isTest
        ? (((robot.facing + 1) % 4) as Direction)
        : (Math.floor(Math.random() * 4) as Direction);
      onSnapshot(`Environment: SCRAMBLER`, robot.id, "SCRAMBLER");
    }
  }
}

/**
 * Updates coin spawners at the start of execution.
 */
export function updateSpawners(
  gameState: {
    hazards: Hazard[];
    robots: RobotState[];
    coins: Position[];
    turnCount: number;
  },
  onSnapshot: SnapshotCallback
) {
  const { hazards, robots, coins, turnCount } = gameState;
  const nextTurn = turnCount + 1;
  let spawned = false;
  hazards.forEach((h) => {
    if (h.type === "COIN_SPAWNER" && h.interval) {
      // Initialize state if missing
      if (h.nextSpawnTurn === undefined) {
        h.nextSpawnTurn = nextTurn + (h.spawnOffset || 0);
      }

      const isOccupied = robots.some((r) => isSamePos(r.position, h.pos));
      const hasCoin = coins.some((c) => isSamePos(c, h.pos));

      // State Machine
      if (h.waitingForClear) {
        if (!isOccupied) {
          h.waitingForClear = false;
          h.nextSpawnTurn = nextTurn + h.interval;
        }
      } else {
        if (nextTurn >= h.nextSpawnTurn) {
          if (!hasCoin) {
            // Try to spawn
            if (isOccupied) {
              // Collect immediately
              const robot = robots.find((r) => isSamePos(r.position, h.pos));
              if (robot) {
                robot.coins += 1;
                onSnapshot(`Spawn Collect`, robot.id, "COIN");
                spawned = true;
              }
              // Enter waiting state
              h.waitingForClear = true;
            } else {
              // Spawn coin
              coins.push({ ...h.pos });
              spawned = true;
              h.nextSpawnTurn = nextTurn + h.interval;
            }
          }
        }
      }
    }
  });
  if (spawned) onSnapshot("Spawned Coins", undefined, "SPAWN");
}