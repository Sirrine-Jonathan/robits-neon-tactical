import { collectCoin, checkSpawnerVacated } from "./utils";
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
  SpecialEffect,
} from "../types";
import { normalizeSpecialMoves, isSpecialMove } from "./specials";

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
  if (robot.skipCommandFlag) {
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
    return { success: false };
  }

  const prevPos = { ...robot.position };
  robot.position = nextPos;
  onSnapshot(
    `Moved to ${robot.position.x},${robot.position.y}`,
    robot.id,
    "MOVE"
  );

  checkSpawnerVacated(prevPos, hazards, allRobots, turnCount);

  const collectAtPosition = () => collectCoin(robot, coins, hazards, onSnapshot, undefined);

  // Initial Move Collection
  collectAtPosition();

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
  // Rotation alone must not repeat this tile, but preserve movement
  // already recorded by a co-located conveyor or slick.
  if (originalFacing !== robot.facing) {
    onSnapshot(`Instant Rotate CW`, robot.id, "ROTATOR", phase);
  }
  collectCoin(); // Check for coin after rotation (position didn't change, but facing did)

}

function handleInstantRotatorCCW(hazard: Hazard, context: InstantHazardContext) {
  const { robot, walls, hazards, allRobots, turnCount, currentGridSize, isTest, onSnapshot, phase, collectCoin } = context;
  const originalFacing = robot.facing;
  robot.facing = (robot.facing + 3) % 4;
  // Rotation alone must not repeat this tile, but preserve movement
  // already recorded by a co-located conveyor or slick.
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

  const collectAtPosition = () => collectCoin(robot, coins, hazards, onSnapshot, phase);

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
      onSnapshot, phase, collectCoin: collectAtPosition, changed: false, momentum: currentMomentum, stop: false,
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

  const collectForRobot = (robot: RobotState) => collectCoin(robot, coins, hazards, onSnapshot, phase);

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

  // 0. Reset ephemeral status flags (e.g. Shock)
  for (const robot of robots) {
    if (robot.skipCommandFlag) {
      robot.skipCommandFlag = false;
    }
  }

  const collectForRobot = (robot: RobotState) => collectCoin(robot, coins, hazards, onSnapshot, "GLOBAL_TURN_END");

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
  effect?: SpecialEffect;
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
  const specialMoves = normalizeSpecialMoves(battle.specialMoves);
  // This turn's programming restriction (blast drain) is consumed by
  // the programs already locked; shields never carry across turns.
  for (const robot of allRobots) {
    robot.drainedSlots = 0;
    robot.shieldActive = false;
    robot.pendingMoveDrain = 0;
  }

  const pushSnapshot = (
    reason: string,
    activeId?: string,
    type?: string,
    cmdIdx?: number,
    phase?: ExecutionPhase,
    effect?: SpecialEffect
  ) => {
    snapshots.push({
      reason,
      phase: phase || (reason === "INITIAL" ? undefined : "ROBOT_COMMANDS"),
      activePlayerId: activeId,
      commandType: type,
      commandIndex: cmdIdx,
      robots: allRobots.map((r) => ({ ...r, position: { ...r.position } })),
      coins: [...currentCoins],
      ...(effect ? { effect } : {}),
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

  // Occupying a coin collects it, as the help text promises. This
  // covers coins that spawned under a robot or were left under one
  // by end-of-turn effects; preview uses this same code path, so
  // projection and execution agree.
  const collectOccupiedCoin = (robot: RobotState, commandIndex?: number) => {
    const idx = currentCoins.findIndex((c) => isSamePos(c, robot.position));
    if (idx !== -1) {
      currentCoins.splice(idx, 1);
      robot.coins += 1;
      pushSnapshot("Coin Collected", robot.id, "COIN", commandIndex);
    }
  };
  for (const robot of allRobots) collectOccupiedCoin(robot);

  const executeCommand = (robot: RobotState, cmd: Command, commandIndex: number) => {
    if (robot.skipCommandFlag) {
      robot.skipCommandFlag = false;
      pushSnapshot("Skipped", robot.id, "SKIP", commandIndex);
      return;
    }

    if (cmd.type === CommandType.TURN_LEFT) {
      robot.facing = (robot.facing + 3) % 4;
      pushSnapshot("Turned Left", robot.id, cmd.type, commandIndex);
      collectOccupiedCoin(robot, commandIndex);
    } else if (cmd.type === CommandType.TURN_RIGHT) {
      robot.facing = (robot.facing + 1) % 4;
      pushSnapshot("Turned Right", robot.id, cmd.type, commandIndex);
      collectOccupiedCoin(robot, commandIndex);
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
      collectOccupiedCoin(robot, commandIndex);
    } else if (isSpecialMove(cmd.type)) {
      executeSpecial(robot, cmd.type, commandIndex);
    }
  };

  // Specials resolve in the same command order as everything else:
  // sequential mode runs each robot's whole program in lock order,
  // interleaved mode runs one slot per robot round-robin. A shield
  // therefore protects against specials that resolve after it in
  // that order, for the rest of the turn, and blocks exactly one hit.
  const executeSpecial = (robot: RobotState, type: string, commandIndex: number) => {
    if (!specialMoves.includes(type as never)) {
      pushSnapshot(`${type} is not enabled in this game`, robot.id, type, commandIndex);
      return;
    }
    if (type === CommandType.SHIELD) {
      robot.shieldActive = true;
      pushSnapshot(`${robot.name} raised Shield`, robot.id, type, commandIndex, undefined, {
        kind: "SHIELD", robotId: robot.id, from: { ...robot.position },
        tiles: [{ ...robot.position }], hitIds: [], blockedIds: [],
      });
      return;
    }
    if (type === CommandType.SHOOT) {
      const delta = DIRECTIONS[robot.facing];
      const tiles: Position[] = [];
      let x = robot.position.x + delta.dx;
      let y = robot.position.y + delta.dy;
      // The bullet travels the full row/column to the far edge,
      // passing over walls, hazards, and coins, hitting every
      // other robit in the line.
      while (x >= 0 && x < currentGridSize && y >= 0 && y < currentGridSize) {
        tiles.push({ x, y });
        x += delta.dx;
        y += delta.dy;
      }
      const hitIds: string[] = [];
      const blockedIds: string[] = [];
      const notes: string[] = [];
      for (const target of allRobots) {
        if (target.id === robot.id) continue;
        if (!tiles.some((t) => isSamePos(t, target.position))) continue;
        if (target.shieldActive) {
          target.shieldActive = false;
          blockedIds.push(target.id);
          notes.push(`${target.name}'s shield blocked it`);
        } else {
          target.coins = Math.max(0, target.coins - 1);
          hitIds.push(target.id);
          notes.push(`${target.name} lost 1 coin`);
        }
      }
      pushSnapshot(
        `${robot.name} shot ${DIRECTIONS[robot.facing].name.toLowerCase()}${notes.length ? `: ${notes.join(", ")}` : ", hitting no one"}`,
        robot.id, type, commandIndex, undefined,
        { kind: "SHOOT", robotId: robot.id, from: { ...robot.position }, direction: robot.facing, tiles, hitIds, blockedIds }
      );
      return;
    }
    // BLAST: all 8 surrounding tiles.
    const tiles: Position[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const tx = robot.position.x + dx;
        const ty = robot.position.y + dy;
        if (tx >= 0 && tx < currentGridSize && ty >= 0 && ty < currentGridSize) {
          tiles.push({ x: tx, y: ty });
        }
      }
    }
    const hitIds: string[] = [];
    const blockedIds: string[] = [];
    const notes: string[] = [];
    for (const target of allRobots) {
      if (target.id === robot.id) continue;
      if (!tiles.some((t) => isSamePos(t, target.position))) continue;
      if (target.shieldActive) {
        target.shieldActive = false;
        blockedIds.push(target.id);
        notes.push(`${target.name}'s shield blocked it`);
      } else {
        target.pendingMoveDrain = Math.min(
          PLAYER_MAX_COMMANDS - 1,
          (target.pendingMoveDrain ?? 0) + 1
        );
        hitIds.push(target.id);
        notes.push(`${target.name} loses a slot next turn`);
      }
    }
    pushSnapshot(
      `${robot.name} blasted${notes.length ? `: ${notes.join(", ")}` : ", hitting no one"}`,
      robot.id, type, commandIndex, undefined,
      { kind: "BLAST", robotId: robot.id, from: { ...robot.position }, tiles, hitIds, blockedIds }
    );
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

  // Shields expire with the turn; blast drain becomes next turn's
  // reduced programming limit.
  for (const robot of allRobots) {
    robot.shieldActive = false;
    robot.drainedSlots = robot.pendingMoveDrain ?? 0;
    robot.pendingMoveDrain = 0;
  }

  const finalState: BattleState = {
    ...battle,
    specialMoves,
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