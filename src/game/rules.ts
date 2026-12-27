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
  Bullet,
  Mine,
} from "../types";
import { normalizeSpecialMoves, isSpecialMove } from "./specials";
import {
  cleanHand, isCardCommand, cardLabel, normalizeCardHandSize, warpPairIdForCard,
  normalizeEnabledCards, parseProgramSubmission, publicRobot, refillHand, resolveEnabledCards,
} from "./cards";
import type { ProgramSubmission } from "../types";
import { getWarpPairInfo } from "./warps";
import { REMOVED_HAZARD_TYPES } from "../types";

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
  | "AFTER_REGISTER"
  | "AFTER_ROBOT_SEQUENCE"
  | "GLOBAL_TURN_END";

/**
 * Interface for Snapshot logic to avoid tying rules to a specific log implementation.
 */
/**
 * A rotator a robot landed on during a register. Rotations are
 * queued, not applied mid-register: every player executes the
 * register against the same pre-hazard facing, then all queued
 * rotations apply together in the register-end hazard phase,
 * before magnets sweep. Player order therefore cannot change
 * whose same-register move resolves before or after a rotation.
 */
export interface PendingRotation {
  robotId: string;
  clockwise: boolean;
}

export type SnapshotCallback = (
  reason: string,
  activePlayerId?: string,
  commandType?: string,
  phase?: ExecutionPhase,
  effect?: SpecialEffect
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
  onSnapshot: SnapshotCallback,
  opts: { ignoreSkip?: boolean; pendingRotations?: PendingRotation[] } = {}
): { success: boolean } {
  if (robot.skipCommandFlag && !opts.ignoreSkip) {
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
    // Narrate the cause: a silent failed move reads as a bug in
    // playback and the resolution log.
    onSnapshot(
      !inBounds
        ? `Move blocked by board edge`
        : isWall
          ? `Move blocked by wall`
          : `Move blocked by another robot`,
      robot.id,
      "MOVE"
    );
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

  resolveInstantHazards(robot, gameState, onSnapshot, moveDir, "ON_MOVE", opts.pendingRotations);

  // 4. Instant Shock
  const shock = hazards.find(
    (h) => isSamePos(h.pos, robot.position) && h.type === "SHOCK"
  );
  if (shock) {
    robot.skipCommandFlag = true;
    onSnapshot(`Lightning shock: next command skipped`, robot.id, "LIGHTNING");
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
  pendingRotations?: PendingRotation[];
  changed: boolean;
  momentum?: Direction;
  stop: boolean;
}

function handleSlick(hazard: Hazard, context: InstantHazardContext) {
  const { robot, walls, hazards, allRobots, turnCount, currentGridSize, isTest, onSnapshot, phase, collectCoin } = context;
  const originalPos = { ...robot.position };
  // Oil always follows momentum: the direction the robot was
  // travelling (its move, a conveyor ride, or a previous slide),
  // never its facing. No momentum means no slide.
  if (context.momentum === undefined) {
    onSnapshot(`Oil slick: no momentum, no slide`, robot.id, "SLICK", phase);
    return;
  }
  const slideDir = context.momentum;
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
  } else {
    const reason =
      sTarget.x < 0 || sTarget.x >= currentGridSize || sTarget.y < 0 || sTarget.y >= currentGridSize
        ? `Oil slide blocked by board edge`
        : walls.some((w) => isSamePos(w, sTarget))
          ? `Oil slide blocked by wall`
          : `Oil slide blocked by another robot`;
    onSnapshot(reason, robot.id, "SLICK", phase);
  }

}

function handleWarp(hazard: Hazard, context: InstantHazardContext) {
  const { robot, walls, hazards, allRobots, turnCount, currentGridSize, isTest, onSnapshot, phase, collectCoin } = context;
  const pair = getWarpPairInfo(hazards, hazard);
  const pairedDestination = pair
    ? hazards.find((h) => h.type === "WARP" && isSamePos(h.pos, pair.destination))
    : undefined;
  const availableWarps = pair
    ? (pairedDestination && !allRobots.some((r) => isSamePos(r.position, pairedDestination.pos)) ? [pairedDestination] : [])
    : hazards.filter(
        (h) =>
          h.type === "WARP" && !h.warpPairId &&
          !isSamePos(h.pos, robot.position) &&
          !allRobots.some((r) => isSamePos(r.position, h.pos))
      );
  if (availableWarps.length === 0) {
    onSnapshot(`Warp blocked: no available warp tile`, robot.id, "WARP", phase);
  }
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
  if (context.pendingRotations) {
    // Deferred to the register-end hazard phase (see
    // PendingRotation). Facing does not change mid-register.
    context.pendingRotations.push({ robotId: robot.id, clockwise: true });
    collectCoin();
    return;
  }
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
  if (context.pendingRotations) {
    // Deferred to the register-end hazard phase (see
    // PendingRotation). Facing does not change mid-register.
    context.pendingRotations.push({ robotId: robot.id, clockwise: false });
    collectCoin();
    return;
  }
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
  phase: ExecutionPhase = "ON_MOVE",
  pendingRotations?: PendingRotation[]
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
        (h.type === "SLICK" ||
          (h.type === "WARP" && (!h.warpPairId || h.warpActive)) ||
          h.type === "INSTANT_ROTATOR_CW" ||
          h.type === "INSTANT_ROTATOR_CCW")
    );

    if (instantHazardsOnTile.length === 0) break; // No instant hazards on current tile, break out

    const context: InstantHazardContext = {
      robot, walls, hazards, allRobots, turnCount, currentGridSize, isTest,
      onSnapshot, phase, collectCoin: collectAtPosition, pendingRotations, changed: false, momentum: currentMomentum, stop: false,
    };
    for (const hazard of instantHazardsOnTile) {
      if (hazard.type === "SLICK") handleSlick(hazard, context);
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
 * Resolves Magnet hazards once per register, in the
 * register-end hazard phase after every player has executed
 * that register (and after conveyors), from the post-register
 * board state. A robot
 * that has already been pulled this turn (tracked in
 * `pulledRobotIds`, owned by executeTurn) is never pulled again
 * until the next turn; a pull blocked by an occupied or walled
 * magnet tile does not consume that robot's one pull.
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
  phase: ExecutionPhase = "AFTER_REGISTER",
  pulledRobotIds?: Set<string>,
  blockedNotifiedRobotIds?: Set<string>,
  immuneNotifiedRobotIds?: Set<string>
) {
  const { walls, hazards, allRobots, coins, turnCount } = gameState;
  // Deterministic sweep order, documented for players: magnets
  // act topmost row first, then leftmost column, regardless of
  // the order they happen to sit in the hazards array. Robots
  // are scanned in board order (topmost row, then leftmost
  // column), never player order, so swapping who moves first
  // cannot change who a contested magnet pulls.
  const magnets = hazards
    .filter((h) => h.type === "MAGNET")
    .sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x);

  const collectForRobot = (robot: RobotState) => collectCoin(robot, coins, hazards, onSnapshot, phase);

  const robotsInBoardOrder = [...allRobots].sort(
    (a, b) =>
      a.position.y - b.position.y ||
      a.position.x - b.position.x ||
      a.id.localeCompare(b.id)
  );
  magnets.forEach((magnet) => {
    robotsInBoardOrder.forEach((robot) => {
      const dx = magnet.pos.x - robot.position.x;
      const dy = magnet.pos.y - robot.position.y;
      if (!(Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && (dx !== 0 || dy !== 0))) return;
      const magnetLabel = `magnet at column ${magnet.pos.x + 1}, row ${magnet.pos.y + 1}`;
      if (pulledRobotIds?.has(robot.id)) {
        // Explain the once-per-turn immunity once, instead of a
        // second adjacent magnet silently doing nothing.
        if (immuneNotifiedRobotIds && !immuneNotifiedRobotIds.has(robot.id)) {
          immuneNotifiedRobotIds.add(robot.id);
          onSnapshot(
            `Magnet pull blocked: ${robot.name} was already pulled this turn, so the ${magnetLabel} cannot pull again until next turn`,
            robot.id,
            "MAGNET",
            phase
          );
        }
        return;
      }
      const occupant = allRobots.find((r) => isSamePos(r.position, magnet.pos));
      const magnetWalled = walls.some((w) => isSamePos(w, magnet.pos));
      // A diagonal pull cannot squeeze through a sealed corner:
      // if both orthogonal tiles beside the diagonal are walls,
      // the magnet is blocked. One wall still lets it slide
      // around the open side. A blocked pull never consumes the
      // robot's one pull for the turn.
      const sealedCorner =
        dx !== 0 && dy !== 0 &&
        walls.some((w) => w.x === robot.position.x + dx && w.y === robot.position.y) &&
        walls.some((w) => w.x === robot.position.x && w.y === robot.position.y + dy);
      if (occupant || magnetWalled || sealedCorner) {
        // Narrate once per robot per turn so a blocked pull is
        // explainable without spamming every command sweep.
        const blockedKey = `${robot.id}:${magnet.pos.x},${magnet.pos.y}:${magnetWalled ? "wall" : sealedCorner ? "sealed-corner" : "occupied"}`;
        if (blockedNotifiedRobotIds && !blockedNotifiedRobotIds.has(blockedKey)) {
          blockedNotifiedRobotIds.add(blockedKey);
          onSnapshot(
            magnetWalled
              ? `Magnet pull blocked: the ${magnetLabel} is on a wall tile; ${robot.name}'s one pull this turn is not used up`
              : sealedCorner
                ? `Magnet pull blocked: walls seal the diagonal corner to the ${magnetLabel}; ${robot.name}'s one pull this turn is not used up`
                : `Magnet pull blocked: ${occupant?.name ?? "another robit"} is already on the ${magnetLabel}; ${robot.name}'s one pull this turn is not used up`,
            robot.id,
            "MAGNET",
            phase
          );
        }
        return;
      }
      const from = { ...robot.position };
      robot.position = { ...magnet.pos };
      pulledRobotIds?.add(robot.id);
      // Carry from/to so playback can slide the robot into the
      // magnet (with a pulse) instead of teleporting it there.
      onSnapshot(
        `Magnet Pull: ${robot.name} pulled ${dx !== 0 && dy !== 0 ? "diagonally " : ""}onto the ${magnetLabel} (once per turn)`,
        robot.id,
        "MAGNET",
        phase,
        {
          kind: "MAGNET",
          robotId: robot.id,
          from,
          to: { ...magnet.pos },
          tiles: [from, { ...magnet.pos }],
          hitIds: [robot.id],
          blockedIds: [],
        }
      );
      collectForRobot(robot);
      // Lightning is active on any landing, including a magnet
      // pull onto a co-located shock tile (saved/custom boards
      // and cramped-board reroll fallbacks). Move-triggered
      // conveyor/oil/warp/rotator effects still do not fire from
      // a magnet pull.
      if (hazards.some((h) => h.type === "SHOCK" && isSamePos(h.pos, robot.position))) {
        robot.skipCommandFlag = true;
        onSnapshot(
          `Lightning shock: ${robot.name} was pulled onto lightning and skips its next command`,
          robot.id,
          "LIGHTNING",
          phase
        );
      }
    });
  });
}

/**
 * End-of-turn cleanup. There are no global turn-end hazards any
 * more (legacy turn-end rotators, pushers, and scramblers were
 * removed; instant rotators and magnets act once per register,
 * after every player has executed that register), so this only
 * clears any
 * leftover shock flag. Kept as an exported step so callers and
 * legacy boards have one obvious place for turn-end cleanup.
 */
export function applyEndOfTurnRules(
  robots: RobotState[],
  _gameState: {
    walls: Position[];
    hazards: Hazard[];
    turnCount: number;
    coins: Position[];
    isTest?: boolean;
    gridSize?: number;
    coinsToWin?: number;
  },
  _onSnapshot: SnapshotCallback
) {
  for (const robot of robots) {
    if (robot.skipCommandFlag) {
      robot.skipCommandFlag = false;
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
          if (hasCoin) {
            // A coin is already waiting here; roll the schedule
            // forward so collecting it starts a real countdown
            // instead of an instant respawn next turn.
            h.nextSpawnTurn = nextTurn + h.interval;
          } else {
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
  // Board layout at this step, so completed-match playback can
  // render through the real board renderer exactly as played
  // (hazard state matters: spawner timing changes turn to turn).
  walls?: Position[];
  hazards?: Hazard[];
  bullets?: Bullet[];
  mines?: Mine[];
  effect?: SpecialEffect;
}

/**
 * Executes a full turn simulation.
 * This logic is SHARED between frontend (Arcade) and backend (Multiplayer).
 */
export interface ExecuteTurnOptions {
  /** Random source for the lightning reroll (tests inject one). */
  random?: () => number;
  /** Override the battle's lightning-reroll setting. */
  rerollLightning?: boolean;
}

export function executeTurn(
  battle: BattleState,
  allMoves: Record<string, Command[] | ProgramSubmission>,
  isTest: boolean = false,
  // Sequencing is always interleaved now; the parameter is kept
  // only so older callers compile. Whole-program turns are gone.
  _sequencingMode?: TurnSequencingMode,
  options: ExecuteTurnOptions = {}
): { finalState: BattleState; snapshots: ExecutionSnapshot[] } {
  const snapshots: ExecutionSnapshot[] = [];

  // Local mutable state for simulation
  let pRobot = { ...battle.playerRobot };
  let enemies = battle.enemies.map((e) => ({ ...e }));
  let currentCoins = [...battle.coins];
  // Drop hazard types that are no longer in the game so boards
  // saved with them stay playable and clean themselves up.
  let currentHazards = battle.hazards
    .filter((h) => !REMOVED_HAZARD_TYPES.has(h.type))
    .map((h) => ({ ...h }));
  const allRobots = [pRobot, ...enemies];
  let currentBullets: Bullet[] = (battle.bullets ?? []).map((b) => ({ ...b, pos: { ...b.pos } }));
  let currentMines: Mine[] = (battle.mines ?? []).map((m) => ({ ...m, pos: { ...m.pos } }));
  // Legacy mines have no armed flag: one whose placer has already
  // left its tile is armed; one still under its placer is not.
  for (const mine of currentMines) {
    if (mine.armed === undefined) {
      const owner = allRobots.find((r) => r.id === mine.ownerId);
      mine.armed = !owner || !isSamePos(owner.position, mine.pos);
    }
  }
  
  const currentGridSize = battle.gridSize || GRID_SIZE;
  const currentCoinsToWin = battle.coinsToWin || COINS_TO_WIN;
  const specialMoves = normalizeSpecialMoves(battle.specialMoves);
  const cardHandSize = normalizeCardHandSize(battle.cardHandSize);
  const enabledCards = resolveEnabledCards(battle.enabledCards, battle.specialMoves);
  // Locked programs, normalized from bare arrays (legacy) or
  // {commands, cardTrashId} envelopes. Card actions are re-validated
  // here against each robot's real hand, so no caller (client,
  // bot, or API) can play or trash a card it does not hold, or
  // play the same card twice. Any number of distinct cards may
  // be played in one turn, plus at most one trash.
  const programs: Record<string, ProgramSubmission> = {};
  for (const [robotId, submission] of Object.entries(allMoves ?? {})) {
    programs[robotId] = parseProgramSubmission(submission);
  }
  for (const robot of allRobots) {
    robot.cardHand = cardHandSize > 0 ? cleanHand(robot.cardHand, enabledCards) : [];
    robot.cardCount = robot.cardHand.length;
  }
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
      // Snapshots are public playback: hand types never ride along,
      // only each robot's public card count.
      robots: allRobots.map((r) => publicRobot({ ...r, position: { ...r.position } })),
      coins: [...currentCoins],
      walls: battle.walls.map((w) => ({ ...w })),
      hazards: currentHazards.map((h) => ({
        ...h,
        pos: { ...h.pos },
        ...(h.targetPos ? { targetPos: { ...h.targetPos } } : {}),
      })),
      bullets: currentBullets.map((b) => ({ ...b, pos: { ...b.pos } })),
      mines: currentMines.map((m) => ({ ...m, pos: { ...m.pos } })),
      ...(effect ? { effect } : {}),
    });
  };

  // A mine arms permanently the first time its placer leaves its
  // tile, however they leave (move, conveyor, or magnet).
  // While the placer stands on it, it is inactive for everyone.
  const armMinesWhosePlacerLeft = () => {
    for (const mine of currentMines) {
      if (mine.armed) continue;
      const owner = allRobots.find((r) => r.id === mine.ownerId);
      if (!owner || !isSamePos(owner.position, mine.pos)) mine.armed = true;
    }
  };

  // 0. Lightning reroll, just before execution: every lightning
  // (SHOCK) tile moves to a fresh open tile that no robit occupies,
  // so a program locked against last turn's lightning positions
  // cannot rely on them. Open means no wall, hazard, coin, mine,
  // bullet, or robit. The count never changes; on a cramped board
  // the fallback keeps tiles distinct and off robits/walls.
  const rerollLightning =
    options.rerollLightning ?? (!isTest && battle.lightningReroll !== false);
  if (rerollLightning) {
    const lightning = currentHazards.filter((h) => h.type === "SHOCK");
    if (lightning.length) {
      const random = options.random ?? Math.random;
      const blocked = new Set<string>();
      const key = (pos: Position) => `${pos.x},${pos.y}`;
      for (const w of battle.walls) blocked.add(key(w));
      for (const h of currentHazards) if (h.type !== "SHOCK") blocked.add(key(h.pos));
      for (const c of currentCoins) blocked.add(key(c));
      for (const m of currentMines) blocked.add(key(m.pos));
      for (const b of currentBullets) blocked.add(key(b.pos));
      for (const r of allRobots) blocked.add(key(r.position));
      const open: Position[] = [];
      for (let y = 0; y < currentGridSize; y++) {
        for (let x = 0; x < currentGridSize; x++) {
          if (!blocked.has(`${x},${y}`)) open.push({ x, y });
        }
      }
      for (let i = open.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [open[i], open[j]] = [open[j], open[i]];
      }
      const chosen = open.slice(0, lightning.length);
      if (chosen.length < lightning.length) {
        // Cramped-board fallback: old lightning tiles first, then
        // any tile that is not a wall or a robit, always distinct.
        const taken = new Set(chosen.map(key));
        const fallback = [
          ...lightning.map((h) => h.pos),
          ...Array.from({ length: currentGridSize * currentGridSize }, (_, i) => ({
            x: i % currentGridSize,
            y: Math.floor(i / currentGridSize),
          })),
        ];
        for (const pos of fallback) {
          if (chosen.length >= lightning.length) break;
          if (taken.has(key(pos))) continue;
          if (battle.walls.some((w) => isSamePos(w, pos))) continue;
          if (allRobots.some((r) => isSamePos(r.position, pos))) continue;
          taken.add(key(pos));
          chosen.push({ ...pos });
        }
      }
      lightning.forEach((hazard, i) => {
        if (chosen[i]) hazard.pos = { ...chosen[i] };
      });
      pushSnapshot(
        `Lightning rerolled to ${lightning
          .map((h) => `column ${h.pos.x + 1}, row ${h.pos.y + 1}`)
          .join("; ")}`,
        undefined,
        "LIGHTNING",
        undefined,
        "EXECUTION_OPENING",
        {
          kind: "LIGHTNING",
          robotId: "",
          from: { ...lightning[0].pos },
          tiles: lightning.map((h) => ({ ...h.pos })),
          hitIds: [],
          blockedIds: [],
        }
      );
    }
  }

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

  const magnetPulledRobotIds = new Set<string>();
  const magnetBlockedNotifiedRobotIds = new Set<string>();
  const magnetImmuneNotifiedRobotIds = new Set<string>();
  // Rotator landings queue here during a register (moves, card
  // steps, oil slides, conveyor rides) and apply together in
  // the register-end hazard phase, before magnets sweep.
  let pendingRotations: PendingRotation[] = [];
  const resolveRobotMagnets = (commandIndex: number) =>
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
      (reason, activeId, type, eventPhase, effect) =>
        pushSnapshot(
          reason,
          activeId,
          type,
          commandIndex,
          eventPhase || "AFTER_REGISTER",
          effect
        ),
      "AFTER_REGISTER",
      magnetPulledRobotIds,
      magnetBlockedNotifiedRobotIds,
      magnetImmuneNotifiedRobotIds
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

  // Trash choices resolve at execution opening: the card leaves the
  // hand (a replacement is dealt after the turn) and only the fact
  // of the trash is narrated, never the card type.
  if (cardHandSize > 0) {
    for (const robot of allRobots) {
      const trashId = programs[robot.id]?.cardTrashId;
      if (!trashId) continue;
      const idx = (robot.cardHand ?? []).findIndex((c) => c.id === trashId);
      if (idx === -1) continue;
      if (idx === -1) continue;
      const trashed = robot.cardHand![idx];
      robot.cardHand!.splice(idx, 1);
      const trashedPair = warpPairIdForCard(trashed.type);
      if (trashedPair) {
        // Finite deck: a trashed endpoint copy never reshuffles.
        robot.spentWarpPairs = [...new Set([...(robot.spentWarpPairs ?? []), trashedPair])];
      }
      robot.cardCount = robot.cardHand!.length;
      pushSnapshot(`${robot.name} trashed a card`, robot.id, "CARD_TRASH", undefined, "EXECUTION_OPENING");
    }
  }

  // Card commands take a register slot and move relative to facing
  // without changing it (except U-Turn). Movement goes through the
  // same processRobotMove as Forward, so coins, conveyors, oil
  // momentum (the step direction), warps, shock, and blocked-move
  // narration all behave identically per tile.
  const executeCard = (robot: RobotState, cmd: Command, commandIndex: number) => {
    const label = cardLabel(cmd.type);
    const hand = robot.cardHand ?? [];
    const idx = hand.findIndex((c) => c.id === cmd.cardId && c.type === cmd.type);
    const isActive = idx !== -1;
    if (cardHandSize === 0 || !isActive) {
      pushSnapshot(
        cardHandSize === 0
          ? `${label} fizzled: cards are off in this game`
          : `${label} fizzled: that card is not in hand`,
        robot.id, cmd.type, commandIndex
      );
      return;
    }
    hand.splice(idx, 1);
    robot.cardCount = hand.length;
    pushSnapshot(`${robot.name} played ${label}`, robot.id, cmd.type, commandIndex);
    const step = (direction: Direction, ignoreSkip = false) => {
      const delta = DIRECTIONS[direction];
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
          pushSnapshot(reason, activeId, type, commandIndex, phase || "ON_MOVE"),
        { ignoreSkip, pendingRotations }
      );
    };
    if (cmd.type === CommandType.CARD_DOUBLE_FORWARD || cmd.type === CommandType.CARD_FORWARD_3) {
      const steps = cmd.type === CommandType.CARD_FORWARD_3 ? 3 : 2;
      for (let i = 0; i < steps; i++) {
        if (i > 0 && allRobots.some((r) => r.coins >= currentCoinsToWin)) break;
        // One command, multiple tiles: shock picked up on an early
        // tile skips the NEXT command, not the rest of this card.
        step(robot.facing, i > 0);
      }
    } else if (cmd.type === CommandType.CARD_U_TURN) {
      robot.facing = ((robot.facing + 2) % 4) as Direction;
      pushSnapshot(`${robot.name} made a U-Turn, now facing ${DIRECTIONS[robot.facing].name.toLowerCase()}`, robot.id, cmd.type, commandIndex);
      collectOccupiedCoin(robot, commandIndex);
    } else if (cmd.type === CommandType.CARD_SIDESTEP_LEFT) {
      step(((robot.facing + 3) % 4) as Direction);
    } else if (cmd.type === CommandType.CARD_SIDESTEP_RIGHT) {
      step(((robot.facing + 1) % 4) as Direction);
    } else if (cmd.type === CommandType.CARD_MAGNET_PULL) {
      const pulled = currentCoins.filter(
        (c) => Math.abs(c.x - robot.position.x) <= 1 &&
          Math.abs(c.y - robot.position.y) <= 1 &&
          !isSamePos(c, robot.position)
      );
      for (const coin of pulled) {
        currentCoins.splice(currentCoins.indexOf(coin), 1);
        robot.coins += 1;
        checkSpawnerVacated(coin, currentHazards, allRobots, battle.turnCount);
      }
      pushSnapshot(
        pulled.length
          ? `${robot.name} Magnet Pull collected ${pulled.length} adjacent coin${pulled.length === 1 ? "" : "s"}`
          : `${robot.name} Magnet Pull found no adjacent coins`,
        robot.id, cmd.type, commandIndex, undefined,
        pulled.length
          ? { kind: "COIN_PULL", robotId: robot.id, from: { ...robot.position },
              tiles: pulled.map((c) => ({ ...c })), hitIds: [robot.id], blockedIds: [] }
          : undefined
      );
      collectOccupiedCoin(robot, commandIndex);
    } else if (warpPairIdForCard(cmd.type)) {
      const pairId = warpPairIdForCard(cmd.type)!;
      // Endpoints only on empty tiles. Empty means, apart from
      // the placer standing there: no wall, no hazard of any kind
      // (conveyor, slick, shock, rotator, magnet, coin spawner, or
      // an existing warp endpoint), no coin, no bullet, and no
      // other robot. Hidden mines do not block: they are hidden,
      // and blocking would leak their location to anyone probing
      // with a warp card. The card returns to hand on failure.
      const blockers: string[] = [];
      if (battle.walls.some((w) => isSamePos(w, robot.position))) blockers.push("a wall");
      const hazardHere = currentHazards.find((h) => isSamePos(h.pos, robot.position));
      if (hazardHere) blockers.push(hazardHere.type === "WARP" ? "an existing warp" : "a hazard");
      if (currentCoins.some((c) => isSamePos(c, robot.position))) blockers.push("a coin");
      if (currentBullets.some((b) => isSamePos(b.pos, robot.position))) blockers.push("a bullet");
      if (allRobots.some((r) => r.id !== robot.id && isSamePos(r.position, robot.position))) blockers.push("another robot");
      if (blockers.length) {
        hand.push({ id: cmd.cardId!, type: cmd.type as any });
        robot.cardCount = hand.length;
        pushSnapshot(
          `${label} could not place an endpoint here: the tile is not empty (${blockers.join(", ")}); card returned to hand`,
          robot.id, cmd.type, commandIndex
        );
        return;
      }
      const mate = currentHazards.find(
        (h) => h.type === "WARP" && h.warpPairId === pairId && h.warpOwnerId === robot.id
      );
      const endpoint: Hazard = {
        type: "WARP",
        pos: { ...robot.position },
        warpPairId: pairId,
        warpOwnerId: robot.id,
        warpOwnerName: robot.name,
        warpActive: !!mate,
        ...(mate ? { targetPos: { ...mate.pos } } : {}),
      };
      currentHazards.push(endpoint);
      if (mate) {
        mate.warpActive = true;
        mate.targetPos = { ...endpoint.pos };
        robot.spentWarpPairs = [...new Set([...(robot.spentWarpPairs ?? []), pairId])];
        pushSnapshot(
          `${robot.name} placed the second ${label} endpoint; the pair is active`,
          robot.id, cmd.type, commandIndex
        );
      } else {
        pushSnapshot(
          `${robot.name} placed a ${label} endpoint; it is inert until its pair is placed`,
          robot.id, cmd.type, commandIndex
        );
      }
    } else if (cmd.type === CommandType.CARD_BACKSTEP || cmd.type === CommandType.CARD_BACKWARD) {
      step(((robot.facing + 2) % 4) as Direction);
    } else if (
      cmd.type === CommandType.CARD_SHOOT || cmd.type === CommandType.CARD_SHIELD ||
      cmd.type === CommandType.CARD_BLAST || cmd.type === CommandType.CARD_MINE ||
      cmd.type === CommandType.CARD_LASER
    ) {
      const effectType = cmd.type.replace("CARD_", "");
      executeSpecial(robot, effectType, commandIndex, cmd.type);
    }
  };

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
    } else if (cmd.type === CommandType.MOVE_FORWARD || cmd.type === CommandType.MOVE_BACKWARD) {
      const facingDelta = DIRECTIONS[robot.facing];
      const delta = cmd.type === CommandType.MOVE_BACKWARD
        ? { dx: -facingDelta.dx, dy: -facingDelta.dy }
        : facingDelta;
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
          pushSnapshot(reason, activeId, type, commandIndex, phase || "ON_MOVE"),
        { pendingRotations }
      );
    } else if (cmd.type === CommandType.STAY) {
      pushSnapshot("Stayed", robot.id, cmd.type, commandIndex);
      collectOccupiedCoin(robot, commandIndex);
    } else if (isCardCommand(cmd.type) || cmd.type === CommandType.CARD_BACKSTEP) {
      executeCard(robot, cmd, commandIndex);
    } else if (isSpecialMove(cmd.type)) {
      executeSpecial(robot, cmd.type, commandIndex);
    }
  };

  // Timing semantics (also in Game Info / How to play):
  // - Turns are always interleaved: slot 1 for every robit in player
  //   order, then slot 2, and so on. Rotators and magnets act
  //   once per register, after every player has executed that
  //   register (conveyors first, then queued rotations, then the
  //   magnet sweep), so no player's same-register move resolves
  //   before a hazard effect while another's resolves after it.
  //   Each robit can be pulled at most once per turn, so a pull
  //   never sticks it in place for the whole turn.
  // - Shield: up from when it resolves until end of turn, blocks
  //   exactly one hit (bullet, laser, blast, or mine), then drops.
  // - Shoot: temporal bullet. It enters the next tile immediately,
  //   then advances one tile at the start of each following round
  //   (including round 1 of later turns) until it hits a robit,
  //   a wall, or leaves the board. A hit robit loses 1 coin only;
  //   robits are never pushed by bullets, and a robit moving onto
  //   a bullet's tile loses 1 coin only too. A shield blocks the
  //   coin loss. The shooter's own bullet never hits them.
  // - Bullets push other bullets: a bullet entering another
  //   bullet's tile pushes that bullet, and any contiguous chain
  //   ahead of it, one tile in the pushing bullet's direction.
  //   The chain shifts front-to-back so each tile vacates before
  //   the bullet behind enters it, and every pushed bullet keeps
  //   its own direction and owner, and still advances in that
  //   direction in the same advance phase, so a sideways push
  //   deflects its path instead of shoving it across the board.
  //   The exception is a head-on push, against the pushed bullet's
  //   direction, which cancels its advance that phase. A wall or
  //   the board edge behind the chain stops the
  //   whole chain: no chain bullet moves, and the pushing bullet
  //   is spent, as if it had hit the wall itself. A bullet pushed
  //   onto a robit hits that robit for 1 coin only and is spent.
  // - Laser: instant beam until a wall stops it, done immediately.
  // - Mine: placed hidden on your tile (not a coin spawner, one
  //   per tile). It is inactive while you stand on it and arms
  //   permanently when you leave; after that the next robit to
  //   land there, including you, loses 1 coin and the mine is
  //   spent. Only the placer sees its marker; the placement moment
  //   is shown in live execution, hidden in playback, and the
  //   explosion reveals the tile (see mineVisibility.ts).
  // - Blast: 8 surrounding tiles, one fewer slot next turn.
  // - Cards: card hand (host-configured size, 0 = off). One
  //   any number of cards per turn, each taking a register slot, and/or
  //   trash one as well. Hands refill after execution.
  const hitWithCoinLoss = (target: RobotState): "hit" | "blocked" => {
    if (target.shieldActive) {
      target.shieldActive = false;
      return "blocked";
    }
    target.coins = Math.max(0, target.coins - 1);
    return "hit";
  };

  // Bullets pushed head-on during the current advance phase: the
  // push cancels their advance for the phase. A bullet pushed
  // sideways or from behind still advances in its own direction.
  let pushedThisAdvance: Set<Bullet> | null = null;

  const removeBullet = (bullet: Bullet) => {
    currentBullets = currentBullets.filter((b) => b !== bullet);
  };

  const bulletHit = (
    bullet: Bullet,
    target: RobotState,
    tile: Position,
    commandIndex?: number,
    ranInto = false
  ) => {
    const result = hitWithCoinLoss(target);
    const owner = allRobots.find((r) => r.id === bullet.ownerId);
    removeBullet(bullet);
    pushSnapshot(
      result === "blocked"
        ? ranInto
          ? `${target.name}'s shield blocked a bullet`
          : `${target.name}'s shield blocked ${owner?.name ?? "a"} bullet`
        : ranInto
          ? `${target.name} ran into a bullet: lost 1 coin`
          : `${owner?.name ?? "A"} bullet hit ${target.name}: lost 1 coin`,
      bullet.ownerId, "BULLET", commandIndex, undefined,
      { kind: "BULLET", robotId: bullet.ownerId, from: { ...tile }, to: { ...tile },
        direction: bullet.direction, tiles: [{ ...tile }],
        hitIds: result === "hit" ? [target.id] : [],
        blockedIds: result === "blocked" ? [target.id] : [],
        pushedIds: [], pushBlocked: false }
    );
  };

  type BulletEntry = "moved" | "pushed" | "hit" | "blocked" | "stopped";

  /**
   * Move a bullet into a tile, resolving what is there: a wall or
   * the edge stops (spends) it, a robit it can hit loses 1 coin
   * only and spends it, and another bullet is pushed (with any
   * contiguous chain ahead) one tile in this bullet's direction.
   * Maintains currentBullets membership: a surviving bullet is in
   * the list at its new tile, a spent one is out before any
   * snapshot is taken.
   */
  const bulletEnterTile = (
    bullet: Bullet,
    tile: Position,
    commandIndex?: number
  ): BulletEntry => {
    const from = { ...bullet.pos };
    const directionName = DIRECTIONS[bullet.direction].name.toLowerCase();
    if (
      tile.x < 0 || tile.x >= currentGridSize ||
      tile.y < 0 || tile.y >= currentGridSize ||
      battle.walls.some((w) => isSamePos(w, tile))
    ) {
      removeBullet(bullet);
      return "stopped";
    }
    // A hittable robit takes precedence over pushing a bullet that
    // happens to share its tile.
    const target = allRobots.find(
      (r) => r.id !== bullet.ownerId && isSamePos(r.position, tile)
    );
    if (target) {
      bullet.pos = { ...tile };
      bulletHit(bullet, target, tile, commandIndex);
      return "hit";
    }
    const delta = DIRECTIONS[bullet.direction];
    const chain: Bullet[] = [];
    let cursor = { ...tile };
    for (;;) {
      const here = currentBullets.filter(
        (b) => b !== bullet && isSamePos(b.pos, cursor)
      );
      if (!here.length) break;
      chain.push(...here);
      cursor = { x: cursor.x + delta.dx, y: cursor.y + delta.dy };
    }
    if (!chain.length) {
      bullet.pos = { ...tile };
      if (!currentBullets.includes(bullet)) currentBullets.push(bullet);
      return "moved";
    }
    const end = cursor;
    if (
      end.x < 0 || end.x >= currentGridSize ||
      end.y < 0 || end.y >= currentGridSize ||
      battle.walls.some((w) => isSamePos(w, end))
    ) {
      removeBullet(bullet);
      pushSnapshot(
        `Bullet push ${directionName} blocked by ${
          end.x < 0 || end.x >= currentGridSize || end.y < 0 || end.y >= currentGridSize
            ? "the board edge"
            : "a wall"
        }`,
        bullet.ownerId, "BULLET", commandIndex, undefined,
        { kind: "BULLET", robotId: bullet.ownerId, from, to: { ...tile },
          direction: bullet.direction, tiles: [{ ...tile }],
          hitIds: [], blockedIds: [], pushedIds: [], pushBlocked: true }
      );
      return "blocked";
    }
    // Shift the chain front-to-back (farthest bullet first) so
    // each tile vacates before the bullet behind enters it. Every
    // pushed bullet keeps its own direction and owner.
    for (let i = chain.length - 1; i >= 0; i--) {
      chain[i].pos = {
        x: chain[i].pos.x + delta.dx,
        y: chain[i].pos.y + delta.dy,
      };
      if ((chain[i].direction + 2) % 4 === bullet.direction) {
        pushedThisAdvance?.add(chain[i]);
      }
    }
    bullet.pos = { ...tile };
    if (!currentBullets.includes(bullet)) currentBullets.push(bullet);
    // Front bullets pushed onto a robit hit it for 1 coin only.
    const hitIds: string[] = [];
    const blockedIds: string[] = [];
    const notes: string[] = [];
    for (const front of chain.filter((b) => isSamePos(b.pos, end))) {
      const frontTarget = allRobots.find(
        (r) => r.id !== front.ownerId && isSamePos(r.position, end)
      );
      if (!frontTarget) continue;
      removeBullet(front);
      // Stacked front bullets land together: only the first one
      // that can hit the robit resolves the coin loss (or shield
      // block); the rest are spent without hitting again.
      if (hitIds.length || blockedIds.length) continue;
      const result = hitWithCoinLoss(frontTarget);
      if (result === "blocked") {
        blockedIds.push(frontTarget.id);
        notes.push(`${frontTarget.name}'s shield blocked it`);
      } else {
        hitIds.push(frontTarget.id);
        notes.push(`${frontTarget.name} lost 1 coin`);
      }
    }
    pushSnapshot(
      (chain.length > 1
        ? `Bullet pushed a bullet chain ${directionName} (${chain.length} bullets)`
        : `Bullet pushed a bullet ${directionName}`) +
        (notes.length ? `; ${notes.join(", ")}` : ""),
      bullet.ownerId, "BULLET", commandIndex, undefined,
      { kind: "BULLET", robotId: bullet.ownerId, from, to: { ...tile },
        direction: bullet.direction, tiles: [{ ...tile }, { ...end }],
        hitIds, blockedIds,
        pushedIds: chain.map((b) => b.id), pushBlocked: false }
    );
    return "pushed";
  };

  const advanceBullets = (commandIndex: number) => {
    // A bullet that would enter another bullet's tile goes before
    // that bullet, so the victim is pushed before it advances in
    // its own direction. Ties keep firing
    // order; a cycle (for example head-on bullets) breaks by
    // firing order too.
    const remaining = [...currentBullets];
    const queue: Bullet[] = [];
    while (remaining.length) {
      const nextTile = (b: Bullet) => ({
        x: b.pos.x + DIRECTIONS[b.direction].dx,
        y: b.pos.y + DIRECTIONS[b.direction].dy,
      });
      let idx = remaining.findIndex(
        (b) =>
          !remaining.some(
            (other) => other !== b && isSamePos(nextTile(other), b.pos)
          )
      );
      if (idx === -1) idx = 0;
      queue.push(remaining.splice(idx, 1)[0]);
    }
    pushedThisAdvance = new Set<Bullet>();
    for (const bullet of queue) {
      if (!currentBullets.includes(bullet)) continue;
      if (pushedThisAdvance.has(bullet)) continue;
      const from = { ...bullet.pos };
      const delta = DIRECTIONS[bullet.direction];
      const next = { x: from.x + delta.dx, y: from.y + delta.dy };
      const entry = bulletEnterTile(bullet, next, commandIndex);
      if (entry === "moved") {
        pushSnapshot(
          `Bullet advanced to column ${next.x + 1}, row ${next.y + 1}`,
          bullet.ownerId, "BULLET", commandIndex, undefined,
          { kind: "BULLET", robotId: bullet.ownerId, from, to: { ...next },
            direction: bullet.direction, tiles: [{ ...next }], hitIds: [], blockedIds: [] }
        );
      } else if (
        entry === "stopped" &&
        next.x >= 0 && next.x < currentGridSize &&
        next.y >= 0 && next.y < currentGridSize
      ) {
        pushSnapshot(
          `Bullet stopped at column ${next.x + 1}, row ${next.y + 1}`,
          bullet.ownerId, "BULLET", commandIndex, undefined,
          { kind: "BULLET", robotId: bullet.ownerId, from, to: { ...next },
            direction: bullet.direction, tiles: [{ ...next }], hitIds: [], blockedIds: [] }
        );
      }
      // "pushed", "hit", and "blocked" already took their snapshot.
    }
    pushedThisAdvance = null;
  };

  // After any command, robits may have landed on mines or bullets
  // (movement, conveyors, magnets, and warps all count).
  const resolveLandings = (commandIndex?: number) => {
    armMinesWhosePlacerLeft();
    for (const robot of allRobots) {
      const mineIdx = currentMines.findIndex(
        (m) => m.armed && isSamePos(m.pos, robot.position)
      );
      if (mineIdx !== -1) {
        const [mine] = currentMines.splice(mineIdx, 1);
        const result = hitWithCoinLoss(robot);
        pushSnapshot(
          result === "blocked"
            ? `${robot.name}'s shield blocked a hidden mine at column ${mine.pos.x + 1}, row ${mine.pos.y + 1}`
            : `${robot.name} triggered a hidden mine at column ${mine.pos.x + 1}, row ${mine.pos.y + 1}: lost 1 coin`,
          mine.ownerId, "MINE", commandIndex, undefined,
          { kind: "MINE", robotId: mine.ownerId, from: { ...mine.pos },
            tiles: [{ ...mine.pos }],
            hitIds: result === "hit" ? [robot.id] : [],
            blockedIds: result === "blocked" ? [robot.id] : [],
            mineAction: result === "hit" ? "exploded" : "blocked" }
        );
      }
      const bulletIdx = currentBullets.findIndex(
        (b) => b.ownerId !== robot.id && isSamePos(b.pos, robot.position)
      );
      if (bulletIdx !== -1) {
        const [bullet] = currentBullets.splice(bulletIdx, 1);
        bulletHit(bullet, robot, { ...bullet.pos }, commandIndex, true);
      }
    }
    armMinesWhosePlacerLeft();
  };

  const executeSpecial = (robot: RobotState, type: string, commandIndex: number, displayType: string = type) => {
    // Shoot/Shield/Blast/Mine/Laser arrive here either as
    // validated cards (displayType CARD_*) or as already-locked
    // legacy programs, which must still resolve. New submissions
    // are gated at submit time, not here.
    if (type === CommandType.SHIELD) {
      robot.shieldActive = true;
      pushSnapshot(`${robot.name} raised Shield`, robot.id, displayType, commandIndex, undefined, {
        kind: "SHIELD", robotId: robot.id, from: { ...robot.position },
        tiles: [{ ...robot.position }], hitIds: [], blockedIds: [],
      });
      return;
    }
    if (type === CommandType.SHOOT) {
      const delta = DIRECTIONS[robot.facing];
      const first = { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy };
      const bullet: Bullet = {
        id: `bullet-${battle.turnCount}-${commandIndex}-${robot.id}`,
        ownerId: robot.id, pos: { ...robot.position }, direction: robot.facing,
      };
      bulletEnterTile(bullet, first, commandIndex);
      pushSnapshot(
        `${robot.name} shot ${DIRECTIONS[robot.facing].name.toLowerCase()}`,
        robot.id, displayType, commandIndex, undefined,
        { kind: "SHOOT", robotId: robot.id, from: { ...robot.position }, to: first,
          direction: robot.facing, tiles: [first], hitIds: [], blockedIds: [] }
      );
      return;
    }
    if (type === CommandType.LASER) {
      const delta = DIRECTIONS[robot.facing];
      const tiles: Position[] = [];
      let x = robot.position.x + delta.dx;
      let y = robot.position.y + delta.dy;
      let stoppedByWall = false;
      while (x >= 0 && x < currentGridSize && y >= 0 && y < currentGridSize) {
        if (battle.walls.some((w) => isSamePos(w, { x, y }))) {
          stoppedByWall = true;
          break;
        }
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
        if (hitWithCoinLoss(target) === "blocked") {
          blockedIds.push(target.id);
          notes.push(`${target.name}'s shield blocked it`);
        } else {
          hitIds.push(target.id);
          notes.push(`${target.name} lost 1 coin`);
        }
      }
      pushSnapshot(
        `${robot.name} fired Laser ${DIRECTIONS[robot.facing].name.toLowerCase()}${notes.length ? `: ${notes.join(", ")}` : ", hitting no one"}${stoppedByWall ? " (beam stopped by a wall)" : ""}`,
        robot.id, displayType, commandIndex, undefined,
        { kind: "LASER", robotId: robot.id, from: { ...robot.position },
          direction: robot.facing, tiles, hitIds, blockedIds }
      );
      return;
    }
    if (type === CommandType.MINE) {
      const onSpawner = currentHazards.some(
        (h) => h.type === "COIN_SPAWNER" && isSamePos(h.pos, robot.position)
      );
      const occupied = currentMines.some((m) => isSamePos(m.pos, robot.position));
      if (onSpawner || occupied) {
        // Never say a hidden mine is already here: that would leak
        // another placer's mine to anyone who tries this tile.
        pushSnapshot(
          `${robot.name} could not place a mine here${onSpawner ? " (coin spawner)" : ""}`,
          robot.id, displayType, commandIndex, undefined,
          { kind: "MINE", robotId: robot.id, from: { ...robot.position },
            tiles: [{ ...robot.position }], hitIds: [], blockedIds: [],
            mineAction: "failed" }
        );
        return;
      }
      currentMines.push({
        id: `mine-${battle.turnCount}-${commandIndex}-${robot.id}`,
        ownerId: robot.id, pos: { ...robot.position }, armed: false,
      });
      pushSnapshot(
        `${robot.name} placed a mine at column ${robot.position.x + 1}, row ${robot.position.y + 1}`,
        robot.id, displayType, commandIndex, undefined,
        { kind: "MINE", robotId: robot.id, from: { ...robot.position },
          tiles: [{ ...robot.position }], hitIds: [], blockedIds: [],
          mineAction: "placed" }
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
      robot.id, displayType, commandIndex, undefined,
      { kind: "BLAST", robotId: robot.id, from: { ...robot.position }, tiles, hitIds, blockedIds }
    );
  };

  // Conveyor phase: after every robot's command in a register,
  // each robit standing on a belt rides exactly one tile in the
  // belt direction. Facing never changes, including on turning
  // belts. Landing on another belt waits for the next register,
  // so you can ride or program a move off. Oil/warp at the
  // destination resolve now; a destination rotator queues for
  // the register-end hazard phase right after conveyors, and
  // magnets sweep after that, from the post-conveyor board.
  // Belts do not chain within the phase.
  const conveyorPhase = (commandIndex: number) => {
    const riders = allRobots
      .map((robot) => ({
        robot,
        belt: currentHazards.find(
          (h) => h.type === "CONVEYOR" && isSamePos(h.pos, robot.position)
        ),
      }))
      .filter((r) => r.belt?.dir !== undefined)
      .map(({ robot, belt }) => {
        const delta = DIRECTIONS[belt!.dir!];
        return {
          robot,
          dir: belt!.dir!,
          from: { ...robot.position },
          to: { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy },
        };
      });
    if (!riders.length) return;
    const riderIds = new Set(riders.map((r) => r.robot.id));
    const movable = new Set<string>();
    for (const rider of riders) {
      const occupant = allRobots.find(
        (r) => r.id !== rider.robot.id && isSamePos(r.position, rider.to)
      );
      const blocked =
        rider.to.x < 0 || rider.to.x >= currentGridSize ||
        rider.to.y < 0 || rider.to.y >= currentGridSize ||
        battle.walls.some((w) => isSamePos(w, rider.to)) ||
        (occupant && !riderIds.has(occupant.id));
      if (!blocked) movable.add(rider.robot.id);
    }
    // A rider behind a blocked rider is blocked too; swaps and
    // cycles of riders all move together.
    let changed = true;
    while (changed) {
      changed = false;
      for (const rider of riders) {
        if (!movable.has(rider.robot.id)) continue;
        const occupant = allRobots.find(
          (r) => r.id !== rider.robot.id && isSamePos(r.position, rider.to)
        );
        if (occupant && riderIds.has(occupant.id) && !movable.has(occupant.id)) {
          movable.delete(rider.robot.id);
          changed = true;
        }
      }
    }
    for (const rider of riders) {
      if (!movable.has(rider.robot.id)) {
        const reason =
          rider.to.x < 0 || rider.to.x >= currentGridSize ||
          rider.to.y < 0 || rider.to.y >= currentGridSize
            ? "board edge"
            : battle.walls.some((w) => isSamePos(w, rider.to))
              ? "wall"
              : "another robot";
        pushSnapshot(
          `Conveyor blocked by ${reason}`,
          rider.robot.id, "CONVEYOR", commandIndex, "AFTER_REGISTER",
          // Belts scroll during the conveyor phase even when this
          // rider is blocked; nobody glides.
          { kind: "CONVEYOR", robotId: rider.robot.id, from: rider.from, to: rider.from, tiles: [rider.from], hitIds: [], blockedIds: [rider.robot.id], riders: [] }
        );
      }
    }
    const moved = riders.filter((r) => movable.has(r.robot.id));
    for (const rider of moved) rider.robot.position = { ...rider.to };
    let glideShown = false;
    for (const rider of moved) {
      pushSnapshot(
        `Conveyor carried ${rider.robot.name} ${DIRECTIONS[rider.dir].name.toLowerCase()}`,
        rider.robot.id, "CONVEYOR", commandIndex, "AFTER_REGISTER",
        {
          kind: "CONVEYOR", robotId: rider.robot.id, from: rider.from, to: rider.to,
          tiles: [rider.from, rider.to], hitIds: moved.map((r) => r.robot.id), blockedIds: [],
          // All riders glide together on the first carried snapshot;
          // later per-rider narration keeps belts scrolling without
          // replaying the glide.
          riders: glideShown ? [] : moved.map((r) => ({ robotId: r.robot.id, from: r.from, to: r.to })),
        }
      );
      glideShown = true;
      checkSpawnerVacated(rider.from, currentHazards, allRobots, battle.turnCount);
      collectOccupiedCoin(rider.robot, commandIndex);
      resolveInstantHazards(
        rider.robot,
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
          pushSnapshot(reason, activeId, type, commandIndex, phase || "AFTER_REGISTER"),
        rider.dir,
        "AFTER_REGISTER",
        pendingRotations
      );
      if (allRobots.some((r) => r.coins >= currentCoinsToWin)) break;
    }
    armMinesWhosePlacerLeft();
    // Landings resolve after the register-end hazard phase, so
    // a magnet can still pull a rider off a mine/bullet tile.
  };

  // Register-end hazard phase: queued rotations apply first
  // (every player already executed this register against their
  // pre-rotation facing), then magnets sweep once from the
  // post-register, post-conveyor board, then mine/bullet
  // landings resolve on final positions.
  const registerHazardPhase = (commandIndex: number) => {
    const queued = pendingRotations;
    pendingRotations = [];
    for (const rotation of queued) {
      const robot = allRobots.find((r) => r.id === rotation.robotId);
      if (!robot) continue;
      robot.facing = ((robot.facing + (rotation.clockwise ? 1 : 3)) % 4) as Direction;
      pushSnapshot(
        rotation.clockwise ? "Instant Rotate CW" : "Instant Rotate CCW",
        robot.id,
        "ROTATOR",
        commandIndex,
        "AFTER_REGISTER"
      );
      collectOccupiedCoin(robot, commandIndex);
    }
    resolveRobotMagnets(commandIndex);
    armMinesWhosePlacerLeft();
    resolveLandings(commandIndex);
  };

  // 2. Interleaved execution: round = command slot. Bullets advance
  // at the start of each round (a bullet fired this round already
  // entered its first tile, so it first advances next round).
  // Cards take register slots, so a program never exceeds the
  // normal register count; legacy over-long programs truncate.
  const maxProgramLength = PLAYER_MAX_COMMANDS;
  for (let commandIndex = 0; commandIndex < maxProgramLength; commandIndex++) {
    if (allRobots.some((r) => r.coins >= currentCoinsToWin)) break;
    advanceBullets(commandIndex);
    for (const robot of allRobots) {
      if (allRobots.some((r) => r.coins >= currentCoinsToWin)) break;
      const cmd = programs[robot.id]?.commands?.[commandIndex];
      if (!cmd) continue;
      executeCommand(robot, cmd, commandIndex);
      armMinesWhosePlacerLeft();
      // No magnet sweep or landings between players in the same
      // register: rotators and magnets resolve once, after every
      // player has executed this register, so player order cannot
      // put one move before a hazard effect and another after it.
    }
    if (!allRobots.some((r) => r.coins >= currentCoinsToWin)) {
      conveyorPhase(commandIndex);
      registerHazardPhase(commandIndex);
    } else {
      pendingRotations = [];
    }
  }

  // 4. End-of-turn cleanup (no global turn-end hazards remain).
  // Apply End-of-Turn Rules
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

  resolveLandings(undefined);

  // Shields expire with the turn; blast drain becomes next turn's
  // reduced programming limit.
  for (const robot of allRobots) {
    robot.shieldActive = false;
    robot.drainedSlots = robot.pendingMoveDrain ?? 0;
    robot.pendingMoveDrain = 0;
    // Used/trashed cards are replaced for the next turn. A robot
    // whose hand was missing/short (seat dealt before cards, or a
    // hand-size increase) is dealt up to size here too.
    const placedWarpEndpoints: Record<string, number> = {};
    for (const h of currentHazards) {
      if (h.type === "WARP" && h.warpPairId && h.warpOwnerId === robot.id) {
        placedWarpEndpoints[h.warpPairId] = (placedWarpEndpoints[h.warpPairId] ?? 0) + 1;
      }
    }
    robot.cardHand = refillHand(robot.cardHand, cardHandSize, Math.random, enabledCards, {
      spentWarpPairs: robot.spentWarpPairs ?? [],
      placedWarpEndpoints,
    });
    robot.cardCount = robot.cardHand.length;
  }

  const finalState: BattleState = {
    ...battle,
    specialMoves,
    cardHandSize,
    enabledCards,
    turnSequencing: "INTERLEAVED",
    bullets: currentBullets,
    mines: currentMines,
    playerRobot: pRobot,
    enemies: enemies,
    coins: currentCoins,
    hazards: currentHazards,
    phase: "PROGRAMMING",
    turn: Team.PLAYER,
    turnCount: battle.turnCount + 1,
    gridSize: currentGridSize,
    coinsToWin: currentCoinsToWin,
    ...(battle.lightningReroll === false ? { lightningReroll: false } : {}),
  };

  return { finalState, snapshots };
}