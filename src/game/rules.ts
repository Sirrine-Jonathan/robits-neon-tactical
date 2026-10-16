// src/game/rules.ts
import {
  BattleState,
  RobotState,
  Command,
  CommandType,
  Position,
  Team,
  Hazard,
  Direction,
  TurnSequencingMode,
} from "../types";

export const GRID_SIZE = 12;
export const PLAYER_MAX_COMMANDS = 7;
export const COINS_TO_WIN = 10;
export const DIRECTIONS = [
  { name: 'NORTH', dx: 0, dy: -1 },
  { name: 'EAST', dx: 1, dy: 0 },
  { name: 'SOUTH', dx: 0, dy: 1 },
  { name: 'WEST', dx: -1, dy: 0 },
];
export const isSamePos = (p1: Position, p2: Position) => p1.x === p2.x && p1.y === p2.y;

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

export type ExecutionPhase =
  | "EXECUTION_OPENING"
  | "ROBOT_COMMANDS"
  | "ON_MOVE"
  | "AFTER_ROBOT_COMMAND"
  | "AFTER_ROBOT_SEQUENCE"
  | "GLOBAL_TURN_END";

/**
 * Interface for Snapshot logic to avoid tying rules to a specific log implementation.
 */
export type SnapshotCallback = (
  reason: string,
  activePlayerId?: string,
  commandType?: string,
  phase?: ExecutionPhase
) => void;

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
    gridSize?: number;
    coinsToWin?: number;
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

  const { walls, hazards, allRobots, coins, isTest, turnCount, gridSize } = gameState;
  const nextPos = { ...targetPos };

  // 1. Initial Collision & Wall Check
  const isWall = walls.some((w) => isSamePos(w, nextPos));
  const isOccupied = isOccupiedByAnother(nextPos, robot.id, allRobots);
  const currentGridSize = gridSize || GRID_SIZE;
  const inBounds =
    nextPos.x >= 0 &&
    nextPos.x < currentGridSize &&
    nextPos.y >= 0 &&
    nextPos.y < currentGridSize;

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

  // Helper to collect coins at current position
  const collectCoin = () => {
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
  };

  // Initial Move Collection
  collectCoin();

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

function checkSpawnerVacated(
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

interface InstantHazardContext {
  robot: RobotState;
  walls: Position[];
  hazards: Hazard[];
  allRobots: RobotState[];
  turnCount: number;
  currentGridSize: number;
  isTest?: boolean;
  onSnapshot: SnapshotCallback;
  phase: ExecutionPhase;
  collectCoin: () => boolean;
  changed: boolean;
  momentum?: Direction;
  stop: boolean;
}

function handleConveyor(hazard: Hazard, context: InstantHazardContext) {
  const { robot, walls, hazards, allRobots, turnCount, currentGridSize, isTest, onSnapshot, phase, collectCoin } = context;
        const currentDir = hazard.dir!;
        let distanceToMove = 1;

        // LOOK AHEAD FIX: Check the IMMEDIATELY adjacent tile (T1) for interactions.
        const t1Pos = {
          x: robot.position.x + DIRECTIONS[currentDir].dx,
          y: robot.position.y + DIRECTIONS[currentDir].dy,
        };
        const t1Hazard = hazards.find((h) => isSamePos(h.pos, t1Pos));

        if (
          t1Hazard &&
          t1Hazard.type === "CONVEYOR"
        ) {
          if (t1Hazard.dir === currentDir) {
            distanceToMove = 2;
          } else if ((t1Hazard.dir! + 2) % 4 === currentDir) {
            distanceToMove = 0;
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
            cTarget.x < currentGridSize &&
            cTarget.y >= 0 &&
            cTarget.y < currentGridSize &&
            !walls.some((w) => isSamePos(w, cTarget)) &&
            !isOccupiedByAnother(cTarget, robot.id, allRobots)
          ) {
            robot.position = cTarget;
            context.changed = true;
            onSnapshot(`Conveyor Slide`, robot.id, "CONVEYOR", phase);
            checkSpawnerVacated(originalPos, hazards, allRobots, turnCount);
            collectCoin();
            context.momentum = currentDir;
          } else {
            // If collision or wall, stop conveyor movement
            if (!isSamePos(originalPos, robot.position)) {
              // Only break the conveyor's movement sequence if some movement occurred
              // and then was blocked.
            }
            break; // Break out of this conveyor's for loop
          }
        }

}

function handleSlick(hazard: Hazard, context: InstantHazardContext) {
  const { robot, walls, hazards, allRobots, turnCount, currentGridSize, isTest, onSnapshot, phase, collectCoin } = context;
        const originalPos = { ...robot.position };
        // Use momentum if available, otherwise fallback to facing
        const slideDir =
          context.momentum !== undefined ? context.momentum : robot.facing;
        const delta = DIRECTIONS[slideDir];
        const sTarget = {
          x: robot.position.x + delta.dx,
          y: robot.position.y + delta.dy,
        };
        if (
          sTarget.x >= 0 &&
          sTarget.x < currentGridSize &&
          sTarget.y >= 0 &&
          sTarget.y < currentGridSize &&
          !walls.some((w) => isSamePos(w, sTarget)) &&
          !isOccupiedByAnother(sTarget, robot.id, allRobots)
        ) {
          robot.position = sTarget;
          context.changed = true;
          onSnapshot(`Oil Slide`, robot.id, "SLICK", phase);
          checkSpawnerVacated(originalPos, hazards, allRobots, turnCount);
          collectCoin();
          context.momentum = slideDir;
        }

}

function handleWarp(hazard: Hazard, context: InstantHazardContext) {
  const { robot, walls, hazards, allRobots, turnCount, currentGridSize, isTest, onSnapshot, phase, collectCoin } = context;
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
          onSnapshot(`Teleported`, robot.id, "WARP", phase);
          checkSpawnerVacated(originalPos, hazards, allRobots, turnCount);
          collectCoin();
          context.momentum = undefined;
          if (!isSamePos(originalPos, robot.position)) {
            context.changed = true;
            // After a warp, we consider this recursive instant hazard resolution complete.
            // The robot has warped; any new hazards at the destination will be processed
            // in subsequent game steps (e.g., next turn or next command).
            context.stop = true; // Force break out of the while loop
            return;
          }
        }

}

function handleInstantRotatorCW(hazard: Hazard, context: InstantHazardContext) {
  const { robot, walls, hazards, allRobots, turnCount, currentGridSize, isTest, onSnapshot, phase, collectCoin } = context;
        const originalFacing = robot.facing;
        robot.facing = (robot.facing + 1) % 4;
        // mark this false always, because letting it be true means that the same rotation
        // will take effect over and over
        context.changed = false;
        if (originalFacing !== robot.facing) {
          onSnapshot(`Instant Rotate CW`, robot.id, "ROTATOR", phase);
        }
        collectCoin(); // Check for coin after rotation (position didn't change, but facing did)

}

function handleInstantRotatorCCW(hazard: Hazard, context: InstantHazardContext) {
  const { robot, walls, hazards, allRobots, turnCount, currentGridSize, isTest, onSnapshot, phase, collectCoin } = context;
        const originalFacing = robot.facing;
        robot.facing = (robot.facing + 3) % 4;
        // mark this false always, because letting it be true means that the same rotation
        // will take effect over and over
        context.changed = false;
        if (originalFacing !== robot.facing) {
          onSnapshot(`Instant Rotate CCW`, robot.id, "ROTATOR", phase);
        }
        collectCoin(); // Check for coin after rotation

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
    gridSize?: number;
    coinsToWin?: number;
  },
  onSnapshot: SnapshotCallback,
  incomingDirection?: Direction,
  phase: ExecutionPhase = "ON_MOVE"
) {
  const { walls, hazards, allRobots, coins, isTest, turnCount, gridSize } = gameState;
  const currentGridSize = gridSize || GRID_SIZE;

  // Helper to collect coins at current position
  const collectCoin = () => {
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
  };

  let currentMomentum = incomingDirection;
  let loopCount = 0;
  while (loopCount < currentGridSize * 2) {
    let changedStateThisIteration = false; // Tracks state changes within this iteration of the while loop

    const instantHazardsOnTile = hazards.filter(
      (h) =>
        isSamePos(h.pos, robot.position) &&
        (h.type === "CONVEYOR" ||
          h.type === "SLICK" ||
          h.type === "WARP" ||
          h.type === "INSTANT_ROTATOR_CW" ||
          h.type === "INSTANT_ROTATOR_CCW")
    );

    if (instantHazardsOnTile.length === 0) break; // No instant hazards on current tile, break out

    const context: InstantHazardContext = {
      robot, walls, hazards, allRobots, turnCount, currentGridSize, isTest,
      onSnapshot, phase, collectCoin, changed: false, momentum: currentMomentum, stop: false,
    };
    for (const hazard of instantHazardsOnTile) {
      if (hazard.type === "CONVEYOR") handleConveyor(hazard, context);
      else if (hazard.type === "SLICK") handleSlick(hazard, context);
      else if (hazard.type === "WARP") handleWarp(hazard, context);
      else if (hazard.type === "INSTANT_ROTATOR_CW") handleInstantRotatorCW(hazard, context);
      else if (hazard.type === "INSTANT_ROTATOR_CCW") handleInstantRotatorCCW(hazard, context);
      if (context.stop) break;
    }
    changedStateThisIteration = context.changed;
    currentMomentum = context.momentum;
    if (context.stop) break;

    if (!changedStateThisIteration) break; // If no state change after processing all hazards on tile, no more recursive effects
    loopCount++;
  }
}

/**
 * Resolves Magnet hazards.
 * Called at the configured turn-sequencing boundary.
 */
export function resolveMagnets(
  gameState: {
    walls: Position[];
    hazards: Hazard[];
    allRobots: RobotState[];
    coins: Position[];
    isTest?: boolean;
    turnCount: number;
    gridSize?: number;
    coinsToWin?: number;
  },
  onSnapshot: SnapshotCallback,
  phase: ExecutionPhase = "AFTER_ROBOT_SEQUENCE"
) {
  const { walls, hazards, allRobots, coins, turnCount } = gameState;
  const magnets = hazards.filter((h) => h.type === "MAGNET");

  // Helper to collect coins
  const collectForRobot = (robot: RobotState) => {
    const idx = coins.findIndex((c) => isSamePos(c, robot.position));
    if (idx !== -1) {
      robot.coins += 1;
      coins.splice(idx, 1);
      onSnapshot(`Collected Coin`, robot.id, "COIN", phase);

      // If coin was on a spawner, set spawner to wait for robot to leave
      const spawner = hazards.find(
        (h) => h.type === "COIN_SPAWNER" && isSamePos(h.pos, robot.position)
      );
      if (spawner) {
        spawner.waitingForClear = true;
      }
    }
  };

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
          onSnapshot(`Magnet Pull`, robot.id, "MAGNET", phase);
          collectForRobot(robot);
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
    gridSize?: number;
    coinsToWin?: number;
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

  // Helper to collect coins
  const collectForRobot = (robot: RobotState) => {
    const idx = coins.findIndex((c) => isSamePos(c, robot.position));
    if (idx !== -1) {
      robot.coins += 1;
      coins.splice(idx, 1);
      onSnapshot(`Collected Coin`, robot.id, "COIN", "GLOBAL_TURN_END");

      // If coin was on a spawner, set spawner to wait for robot to leave
      const spawner = hazards.find(
        (h) => h.type === "COIN_SPAWNER" && isSamePos(h.pos, robot.position)
      );
      if (spawner) {
        spawner.waitingForClear = true;
      }
    }
  };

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
      const { gridSize } = gameState;
      const currentGridSize = gridSize || GRID_SIZE;
      if (
        pTarget.x >= 0 &&
        pTarget.x < currentGridSize &&
        pTarget.y >= 0 &&
        pTarget.y < currentGridSize &&
        !walls.some((w) => isSamePos(w, pTarget)) &&
        !robots.some((r) => isSamePos(r.position, pTarget))
      ) {
        robot.position = pTarget;
        onSnapshot(`Environment: PUSHER`, robot.id, "PUSHER", "GLOBAL_TURN_END");
        collectForRobot(robot);
        resolveInstantHazards(
          robot,
          { ...gameState, allRobots: robots },
          onSnapshot,
          h.dir, // Pass pusher direction
          "GLOBAL_TURN_END"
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
      onSnapshot(`Environment: ROTATOR`, robot.id, "ROTATOR", "GLOBAL_TURN_END");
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
      onSnapshot(`Environment: SCRAMBLER`, robot.id, "SCRAMBLER", "GLOBAL_TURN_END");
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
    gridSize?: number;
    coinsToWin?: number;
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
                onSnapshot(`Spawn Collect`, robot.id, "COIN", "EXECUTION_OPENING");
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
  if (spawned) onSnapshot("Spawned Coins", undefined, "SPAWN", "EXECUTION_OPENING");
}

export interface ExecutionSnapshot {
  reason: string;
  phase?: ExecutionPhase;
  activePlayerId?: string;
  commandType?: string;
  commandIndex?: number;
  robots: RobotState[];
  coins: Position[];
}

/**
 * Executes a full turn simulation.
 * This logic is SHARED between frontend (Arcade) and backend (Multiplayer).
 */
export function executeTurn(
  battle: BattleState,
  allMoves: Record<string, Command[]>,
  isTest: boolean = false,
  sequencingMode: TurnSequencingMode = battle.turnSequencing || "SEQUENTIAL"
): { finalState: BattleState; snapshots: ExecutionSnapshot[] } {
  const snapshots: ExecutionSnapshot[] = [];

  // Local mutable state for simulation
  let pRobot = { ...battle.playerRobot };
  let enemies = battle.enemies.map((e) => ({ ...e }));
  let currentCoins = [...battle.coins];
  let currentHazards = battle.hazards.map((h) => ({ ...h }));
  const allRobots = [pRobot, ...enemies];
  
  const currentGridSize = battle.gridSize || GRID_SIZE;
  const currentCoinsToWin = battle.coinsToWin || COINS_TO_WIN;

  const pushSnapshot = (
    reason: string,
    activeId?: string,
    type?: string,
    cmdIdx?: number,
    phase?: ExecutionPhase
  ) => {
    snapshots.push({
      reason,
      phase: phase || (reason === "INITIAL" ? undefined : "ROBOT_COMMANDS"),
      activePlayerId: activeId,
      commandType: type,
      commandIndex: cmdIdx,
      robots: allRobots.map((r) => ({ ...r })),
      coins: [...currentCoins],
    });
  };

  // 1. Update spawners at START of execution
  updateSpawners(
    {
      hazards: currentHazards,
      robots: allRobots,
      coins: currentCoins,
      turnCount: battle.turnCount,
      gridSize: currentGridSize,
      coinsToWin: currentCoinsToWin,
    },
    (reason, activeId, type, phase) => pushSnapshot(reason, activeId, type, undefined, phase)
  );

  const resolveRobotMagnets = (phase: ExecutionPhase) =>
    resolveMagnets(
      {
        walls: battle.walls,
        hazards: currentHazards,
        allRobots,
        coins: currentCoins,
        isTest,
        turnCount: battle.turnCount,
        gridSize: currentGridSize,
        coinsToWin: currentCoinsToWin,
      },
      (reason, activeId, type, eventPhase) =>
        pushSnapshot(reason, activeId, type, undefined, eventPhase || phase),
      phase
    );

  const executeCommand = (robot: RobotState, cmd: Command, commandIndex: number) => {
    if (robot.skipCommandFlag) {
      robot.skipCommandFlag = false;
      pushSnapshot("Skipped", robot.id, "SKIP", commandIndex);
      return;
    }

    if (cmd.type === CommandType.TURN_LEFT) {
      robot.facing = (robot.facing + 3) % 4;
      pushSnapshot("Turned Left", robot.id, cmd.type, commandIndex);
    } else if (cmd.type === CommandType.TURN_RIGHT) {
      robot.facing = (robot.facing + 1) % 4;
      pushSnapshot("Turned Right", robot.id, cmd.type, commandIndex);
    } else if (cmd.type === CommandType.MOVE_FORWARD) {
      const delta = DIRECTIONS[robot.facing];
      processRobotMove(
        robot,
        { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy },
        {
          walls: battle.walls,
          hazards: currentHazards,
          allRobots,
          coins: currentCoins,
          isTest,
          turnCount: battle.turnCount,
          gridSize: currentGridSize,
          coinsToWin: currentCoinsToWin,
        },
        (reason, activeId, type, phase) =>
          pushSnapshot(reason, activeId, type, commandIndex, phase || "ON_MOVE")
      );
    } else if (cmd.type === CommandType.STAY) {
      pushSnapshot("Stayed", robot.id, cmd.type, commandIndex);
    }
  };

  // 2. Execute Robot Commands
  if (sequencingMode === "INTERLEAVED") {
    for (let commandIndex = 0; commandIndex < PLAYER_MAX_COMMANDS; commandIndex++) {
      for (const robot of allRobots) {
        if (allRobots.some((r) => r.coins >= currentCoinsToWin)) break;
        const cmd = allMoves[robot.id]?.[commandIndex];
        if (!cmd) continue;
        executeCommand(robot, cmd, commandIndex);
        resolveRobotMagnets("AFTER_ROBOT_COMMAND");
      }
      if (allRobots.some((r) => r.coins >= currentCoinsToWin)) break;
    }
  } else {
    for (const robot of allRobots) {
      if (allRobots.some((r) => r.coins >= currentCoinsToWin)) break;
      const robotMoves = allMoves[robot.id] || [];

      for (let m = 0; m < PLAYER_MAX_COMMANDS; m++) {
        const cmd = robotMoves[m];
        if (!cmd) continue;
        executeCommand(robot, cmd, m);
        if (allRobots.some((r) => r.coins >= currentCoinsToWin)) break;
      }

      // 3. Resolve Magnets after each robot's sequence
      resolveRobotMagnets("AFTER_ROBOT_SEQUENCE");
    }
  }

  // 4. Apply End-of-Turn Rules
  if (!allRobots.some((r) => r.coins >= currentCoinsToWin)) {
    applyEndOfTurnRules(
      allRobots,
      {
        walls: battle.walls,
        hazards: currentHazards,
        turnCount: battle.turnCount,
        coins: currentCoins,
        isTest,
        gridSize: currentGridSize,
        coinsToWin: currentCoinsToWin,
      },
      (reason, activeId, type, phase) =>
        pushSnapshot(reason, activeId, type, undefined, phase || "GLOBAL_TURN_END")
    );
  }

  const finalState: BattleState = {
    ...battle,
    playerRobot: pRobot,
    enemies: enemies,
    coins: currentCoins,
    hazards: currentHazards,
    phase: "PROGRAMMING",
    turn: Team.PLAYER,
    turnCount: battle.turnCount + 1,
    gridSize: currentGridSize,
    coinsToWin: currentCoinsToWin,
  };

  return { finalState, snapshots };
}