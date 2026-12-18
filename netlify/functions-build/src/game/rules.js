"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isSamePos = exports.DIRECTIONS = exports.COINS_TO_WIN = exports.PLAYER_MAX_COMMANDS = exports.GRID_SIZE = void 0;
exports.isOccupiedByAnother = isOccupiedByAnother;
exports.processRobotMove = processRobotMove;
exports.resolveInstantHazards = resolveInstantHazards;
exports.resolveMagnets = resolveMagnets;
exports.applyEndOfTurnRules = applyEndOfTurnRules;
exports.updateSpawners = updateSpawners;
exports.executeTurn = executeTurn;
const utils_1 = require("./utils");
// src/game/rules.ts
const types_1 = require("../types");
const specials_1 = require("./specials");
const types_2 = require("../types");
exports.GRID_SIZE = 12;
exports.PLAYER_MAX_COMMANDS = 7;
exports.COINS_TO_WIN = 10;
exports.DIRECTIONS = [
    { name: 'NORTH', dx: 0, dy: -1 },
    { name: 'EAST', dx: 1, dy: 0 },
    { name: 'SOUTH', dx: 0, dy: 1 },
    { name: 'WEST', dx: -1, dy: 0 },
];
const isSamePos = (p1, p2) => p1.x === p2.x && p1.y === p2.y;
exports.isSamePos = isSamePos;
/**
 * Basic collision check.
 */
function isOccupiedByAnother(pos, currentRobotId, allRobots) {
    return allRobots.some((r) => r.id !== currentRobotId && (0, exports.isSamePos)(r.position, pos));
}
/**
 * The core movement and instant-hazard resolution loop.
 */
function processRobotMove(robot, targetPos, gameState, onSnapshot) {
    if (robot.skipCommandFlag) {
        robot.skipCommandFlag = false;
        onSnapshot(`Skipped`, robot.id, "SKIP");
        return { success: true };
    }
    const { walls, hazards, allRobots, coins, isTest, turnCount, gridSize } = gameState;
    const nextPos = { ...targetPos };
    // 1. Initial Collision & Wall Check
    const isWall = walls.some((w) => (0, exports.isSamePos)(w, nextPos));
    const isOccupied = isOccupiedByAnother(nextPos, robot.id, allRobots);
    const currentGridSize = gridSize || exports.GRID_SIZE;
    const inBounds = nextPos.x >= 0 &&
        nextPos.x < currentGridSize &&
        nextPos.y >= 0 &&
        nextPos.y < currentGridSize;
    if (!inBounds || isWall || isOccupied) {
        // Narrate the cause: a silent failed move reads as a bug in
        // playback and the resolution log.
        onSnapshot(!inBounds
            ? `Move blocked by board edge`
            : isWall
                ? `Move blocked by wall`
                : `Move blocked by another robot`, robot.id, "MOVE");
        return { success: false };
    }
    const prevPos = { ...robot.position };
    robot.position = nextPos;
    onSnapshot(`Moved to ${robot.position.x},${robot.position.y}`, robot.id, "MOVE");
    (0, utils_1.checkSpawnerVacated)(prevPos, hazards, allRobots, turnCount);
    const collectAtPosition = () => (0, utils_1.collectCoin)(robot, coins, hazards, onSnapshot, undefined);
    // Initial Move Collection
    collectAtPosition();
    let moveDir;
    const dx = nextPos.x - prevPos.x;
    const dy = nextPos.y - prevPos.y;
    if (dx === 1 && dy === 0)
        moveDir = types_1.Direction.EAST;
    else if (dx === -1 && dy === 0)
        moveDir = types_1.Direction.WEST;
    else if (dy === 1 && dx === 0)
        moveDir = types_1.Direction.SOUTH;
    else if (dy === -1 && dx === 0)
        moveDir = types_1.Direction.NORTH;
    resolveInstantHazards(robot, gameState, onSnapshot, moveDir);
    // 4. Instant Shock
    const shock = hazards.find((h) => (0, exports.isSamePos)(h.pos, robot.position) && h.type === "SHOCK");
    if (shock) {
        robot.skipCommandFlag = true;
        onSnapshot(`System Shock`, robot.id, "SHOCK");
    }
    return { success: true };
}
function handleConveyor(hazard, context) {
    const { robot, walls, hazards, allRobots, turnCount, currentGridSize, isTest, onSnapshot, phase, collectCoin } = context;
    const currentDir = hazard.dir;
    let distanceToMove = 1;
    // LOOK AHEAD FIX: Check the IMMEDIATELY adjacent tile (T1) for interactions.
    const t1Pos = {
        x: robot.position.x + exports.DIRECTIONS[currentDir].dx,
        y: robot.position.y + exports.DIRECTIONS[currentDir].dy,
    };
    const t1Hazard = hazards.find((h) => (0, exports.isSamePos)(h.pos, t1Pos));
    if (t1Hazard &&
        t1Hazard.type === "CONVEYOR") {
        if (t1Hazard.dir === currentDir) {
            distanceToMove = 2;
        }
        else if ((t1Hazard.dir + 2) % 4 === currentDir) {
            distanceToMove = 0;
            onSnapshot(`Conveyor held by head-on belt`, robot.id, "CONVEYOR", phase);
        }
        else {
            distanceToMove = 1;
            // This logic allows other hazards on the tile to potentially affect the robot.
        }
    }
    for (let i = 0; i < distanceToMove; i++) {
        const originalPos = { ...robot.position };
        const delta = exports.DIRECTIONS[currentDir];
        const cTarget = {
            x: robot.position.x + delta.dx,
            y: robot.position.y + delta.dy,
        };
        const targetConveyor = hazards.find((h) => h.type === "CONVEYOR" && (0, exports.isSamePos)(h.pos, cTarget));
        if (targetConveyor &&
            context.visitedConveyors.has(`${cTarget.x},${cTarget.y}`)) {
            // Saved/custom boards can contain a conveyor cycle even
            // though generation now rejects them. Stop before
            // re-entering a belt already used in this resolution so
            // the robot makes one trip around instead of orbiting
            // until the loop cap.
            onSnapshot(`Conveyor loop stopped`, robot.id, "CONVEYOR", phase);
            break;
        }
        if (cTarget.x >= 0 &&
            cTarget.x < currentGridSize &&
            cTarget.y >= 0 &&
            cTarget.y < currentGridSize &&
            !walls.some((w) => (0, exports.isSamePos)(w, cTarget)) &&
            !isOccupiedByAnother(cTarget, robot.id, allRobots)) {
            robot.position = cTarget;
            if (targetConveyor) {
                context.visitedConveyors.add(`${cTarget.x},${cTarget.y}`);
            }
            context.changed = true;
            onSnapshot(`Conveyor Slide`, robot.id, "CONVEYOR", phase);
            (0, utils_1.checkSpawnerVacated)(originalPos, hazards, allRobots, turnCount);
            collectCoin();
            context.momentum = currentDir;
        }
        else {
            // If collision or wall, stop conveyor movement and say why.
            const reason = cTarget.x < 0 || cTarget.x >= currentGridSize || cTarget.y < 0 || cTarget.y >= currentGridSize
                ? `Conveyor blocked by board edge`
                : walls.some((w) => (0, exports.isSamePos)(w, cTarget))
                    ? `Conveyor blocked by wall`
                    : `Conveyor blocked by another robot`;
            onSnapshot(reason, robot.id, "CONVEYOR", phase);
            break; // Break out of this conveyor's for loop
        }
    }
}
function handleSlick(hazard, context) {
    const { robot, walls, hazards, allRobots, turnCount, currentGridSize, isTest, onSnapshot, phase, collectCoin } = context;
    const originalPos = { ...robot.position };
    // Oil always follows momentum: the direction the robot was
    // travelling (its move, a conveyor push, or a previous slide),
    // never its facing. No momentum means no slide.
    if (context.momentum === undefined) {
        onSnapshot(`Oil slick: no momentum, no slide`, robot.id, "SLICK", phase);
        return;
    }
    const slideDir = context.momentum;
    const delta = exports.DIRECTIONS[slideDir];
    const sTarget = {
        x: robot.position.x + delta.dx,
        y: robot.position.y + delta.dy,
    };
    if (sTarget.x >= 0 &&
        sTarget.x < currentGridSize &&
        sTarget.y >= 0 &&
        sTarget.y < currentGridSize &&
        !walls.some((w) => (0, exports.isSamePos)(w, sTarget)) &&
        !isOccupiedByAnother(sTarget, robot.id, allRobots)) {
        robot.position = sTarget;
        context.changed = true;
        onSnapshot(`Oil Slide`, robot.id, "SLICK", phase);
        (0, utils_1.checkSpawnerVacated)(originalPos, hazards, allRobots, turnCount);
        collectCoin();
        context.momentum = slideDir;
    }
    else {
        const reason = sTarget.x < 0 || sTarget.x >= currentGridSize || sTarget.y < 0 || sTarget.y >= currentGridSize
            ? `Oil slide blocked by board edge`
            : walls.some((w) => (0, exports.isSamePos)(w, sTarget))
                ? `Oil slide blocked by wall`
                : `Oil slide blocked by another robot`;
        onSnapshot(reason, robot.id, "SLICK", phase);
    }
}
function handleWarp(hazard, context) {
    const { robot, walls, hazards, allRobots, turnCount, currentGridSize, isTest, onSnapshot, phase, collectCoin } = context;
    const availableWarps = hazards.filter((h) => h.type === "WARP" &&
        !(0, exports.isSamePos)(h.pos, robot.position) &&
        !allRobots.some((r) => (0, exports.isSamePos)(r.position, h.pos)));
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
        (0, utils_1.checkSpawnerVacated)(originalPos, hazards, allRobots, turnCount);
        collectCoin();
        context.momentum = undefined;
        if (!(0, exports.isSamePos)(originalPos, robot.position)) {
            context.changed = true;
            // After a warp, we consider this recursive instant hazard resolution complete.
            // The robot has warped; any new hazards at the destination will be processed
            // in subsequent game steps (e.g., next turn or next command).
            context.stop = true; // Force break out of the while loop
            return;
        }
    }
}
function handleInstantRotatorCW(hazard, context) {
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
function handleInstantRotatorCCW(hazard, context) {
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
function resolveInstantHazards(robot, gameState, onSnapshot, incomingDirection, phase = "ON_MOVE") {
    const { walls, hazards, allRobots, coins, isTest, turnCount, gridSize } = gameState;
    const currentGridSize = gridSize || exports.GRID_SIZE;
    const collectAtPosition = () => (0, utils_1.collectCoin)(robot, coins, hazards, onSnapshot, phase);
    let currentMomentum = incomingDirection;
    const visitedConveyors = new Set();
    let loopCount = 0;
    while (loopCount < currentGridSize * 2) {
        let changedStateThisIteration = false; // Tracks state changes within this iteration of the while loop
        const instantHazardsOnTile = hazards.filter((h) => (0, exports.isSamePos)(h.pos, robot.position) &&
            (h.type === "CONVEYOR" ||
                h.type === "SLICK" ||
                h.type === "WARP" ||
                h.type === "INSTANT_ROTATOR_CW" ||
                h.type === "INSTANT_ROTATOR_CCW"));
        if (instantHazardsOnTile.length === 0)
            break; // No instant hazards on current tile, break out
        const context = {
            robot, walls, hazards, allRobots, turnCount, currentGridSize, isTest,
            onSnapshot, phase, collectCoin: collectAtPosition, changed: false, momentum: currentMomentum, stop: false,
            visitedConveyors,
        };
        for (const hazard of instantHazardsOnTile) {
            if (hazard.type === "CONVEYOR") {
                visitedConveyors.add(`${hazard.pos.x},${hazard.pos.y}`);
                handleConveyor(hazard, context);
            }
            else if (hazard.type === "SLICK")
                handleSlick(hazard, context);
            else if (hazard.type === "WARP")
                handleWarp(hazard, context);
            else if (hazard.type === "INSTANT_ROTATOR_CW")
                handleInstantRotatorCW(hazard, context);
            else if (hazard.type === "INSTANT_ROTATOR_CCW")
                handleInstantRotatorCCW(hazard, context);
            if (context.stop)
                break;
        }
        changedStateThisIteration = context.changed;
        currentMomentum = context.momentum;
        if (context.stop)
            break;
        if (!changedStateThisIteration)
            break; // If no state change after processing all hazards on tile, no more recursive effects
        loopCount++;
    }
}
/**
 * Resolves Magnet hazards immediately after a command. A robot
 * that has already been pulled this turn (tracked in
 * `pulledRobotIds`, owned by executeTurn) is never pulled again
 * until the next turn; a pull blocked by an occupied or walled
 * magnet tile does not consume that robot's one pull.
 */
function resolveMagnets(gameState, onSnapshot, phase = "AFTER_ROBOT_COMMAND", pulledRobotIds, blockedNotifiedRobotIds) {
    const { walls, hazards, allRobots, coins, turnCount } = gameState;
    // Deterministic sweep order, documented for players: magnets
    // act topmost row first, then leftmost column, regardless of
    // the order they happen to sit in the hazards array. Robots
    // are scanned in player order for each magnet.
    const magnets = hazards
        .filter((h) => h.type === "MAGNET")
        .sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x);
    const collectForRobot = (robot) => (0, utils_1.collectCoin)(robot, coins, hazards, onSnapshot, phase);
    magnets.forEach((magnet) => {
        allRobots.forEach((robot) => {
            if (pulledRobotIds?.has(robot.id))
                return;
            const dx = magnet.pos.x - robot.position.x;
            const dy = magnet.pos.y - robot.position.y;
            if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && (dx !== 0 || dy !== 0)) {
                const magnetOccupied = allRobots.some((r) => (0, exports.isSamePos)(r.position, magnet.pos));
                const magnetWalled = walls.some((w) => (0, exports.isSamePos)(w, magnet.pos));
                if (magnetOccupied || magnetWalled) {
                    // Narrate once per robot per turn so a blocked pull is
                    // explainable without spamming every command sweep.
                    if (blockedNotifiedRobotIds && !blockedNotifiedRobotIds.has(robot.id)) {
                        blockedNotifiedRobotIds.add(robot.id);
                        onSnapshot(magnetWalled
                            ? `Magnet pull blocked: tile is a wall`
                            : `Magnet pull blocked: tile occupied`, robot.id, "MAGNET", phase);
                    }
                    return;
                }
                if (!magnetOccupied && !magnetWalled) {
                    const from = { ...robot.position };
                    robot.position = { ...magnet.pos };
                    pulledRobotIds?.add(robot.id);
                    // Carry from/to so playback can slide the robot into the
                    // magnet (with a pulse) instead of teleporting it there.
                    onSnapshot(`Magnet Pull`, robot.id, "MAGNET", phase, {
                        kind: "MAGNET",
                        robotId: robot.id,
                        from,
                        to: { ...magnet.pos },
                        tiles: [from, { ...magnet.pos }],
                        hitIds: [robot.id],
                        blockedIds: [],
                    });
                    collectForRobot(robot);
                }
            }
        });
    });
}
/**
 * End-of-turn cleanup. There are no global turn-end hazards any
 * more (rotators, pushers, and scramblers were removed; magnets
 * act immediately after each command), so this only clears any
 * leftover shock flag. Kept as an exported step so callers and
 * legacy boards have one obvious place for turn-end cleanup.
 */
function applyEndOfTurnRules(robots, _gameState, _onSnapshot) {
    for (const robot of robots) {
        if (robot.skipCommandFlag) {
            robot.skipCommandFlag = false;
        }
    }
}
/**
 * Updates coin spawners at the start of execution.
 */
function updateSpawners(gameState, onSnapshot) {
    const { hazards, robots, coins, turnCount } = gameState;
    const nextTurn = turnCount + 1;
    let spawned = false;
    hazards.forEach((h) => {
        if (h.type === "COIN_SPAWNER" && h.interval) {
            // Initialize state if missing
            if (h.nextSpawnTurn === undefined) {
                h.nextSpawnTurn = nextTurn + (h.spawnOffset || 0);
            }
            const isOccupied = robots.some((r) => (0, exports.isSamePos)(r.position, h.pos));
            const hasCoin = coins.some((c) => (0, exports.isSamePos)(c, h.pos));
            // State Machine
            if (h.waitingForClear) {
                if (!isOccupied) {
                    h.waitingForClear = false;
                    h.nextSpawnTurn = nextTurn + h.interval;
                }
            }
            else {
                if (nextTurn >= h.nextSpawnTurn) {
                    if (hasCoin) {
                        // A coin is already waiting here; roll the schedule
                        // forward so collecting it starts a real countdown
                        // instead of an instant respawn next turn.
                        h.nextSpawnTurn = nextTurn + h.interval;
                    }
                    else {
                        // Try to spawn
                        if (isOccupied) {
                            // Collect immediately
                            const robot = robots.find((r) => (0, exports.isSamePos)(r.position, h.pos));
                            if (robot) {
                                robot.coins += 1;
                                onSnapshot(`Spawn Collect`, robot.id, "COIN", "EXECUTION_OPENING");
                                spawned = true;
                            }
                            // Enter waiting state
                            h.waitingForClear = true;
                        }
                        else {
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
    if (spawned)
        onSnapshot("Spawned Coins", undefined, "SPAWN", "EXECUTION_OPENING");
}
/**
 * Executes a full turn simulation.
 * This logic is SHARED between frontend (Arcade) and backend (Multiplayer).
 */
function executeTurn(battle, allMoves, isTest = false, 
// Sequencing is always interleaved now; the parameter is kept
// only so older callers compile. Whole-program turns are gone.
_sequencingMode) {
    const snapshots = [];
    // Local mutable state for simulation
    let pRobot = { ...battle.playerRobot };
    let enemies = battle.enemies.map((e) => ({ ...e }));
    let currentCoins = [...battle.coins];
    // Drop hazard types that are no longer in the game so boards
    // saved with them stay playable and clean themselves up.
    let currentHazards = battle.hazards
        .filter((h) => !types_2.REMOVED_HAZARD_TYPES.has(h.type))
        .map((h) => ({ ...h }));
    const allRobots = [pRobot, ...enemies];
    let currentBullets = (battle.bullets ?? []).map((b) => ({ ...b, pos: { ...b.pos } }));
    let currentMines = (battle.mines ?? []).map((m) => ({ ...m, pos: { ...m.pos } }));
    const currentGridSize = battle.gridSize || exports.GRID_SIZE;
    const currentCoinsToWin = battle.coinsToWin || exports.COINS_TO_WIN;
    const specialMoves = (0, specials_1.normalizeSpecialMoves)(battle.specialMoves);
    // This turn's programming restriction (blast drain) is consumed by
    // the programs already locked; shields never carry across turns.
    for (const robot of allRobots) {
        robot.drainedSlots = 0;
        robot.shieldActive = false;
        robot.pendingMoveDrain = 0;
    }
    const pushSnapshot = (reason, activeId, type, cmdIdx, phase, effect) => {
        snapshots.push({
            reason,
            phase: phase || (reason === "INITIAL" ? undefined : "ROBOT_COMMANDS"),
            activePlayerId: activeId,
            commandType: type,
            commandIndex: cmdIdx,
            robots: allRobots.map((r) => ({ ...r, position: { ...r.position } })),
            coins: [...currentCoins],
            bullets: currentBullets.map((b) => ({ ...b, pos: { ...b.pos } })),
            mines: currentMines.map((m) => ({ ...m, pos: { ...m.pos } })),
            ...(effect ? { effect } : {}),
        });
    };
    // 1. Update spawners at START of execution
    updateSpawners({
        hazards: currentHazards,
        robots: allRobots,
        coins: currentCoins,
        turnCount: battle.turnCount,
        gridSize: currentGridSize,
        coinsToWin: currentCoinsToWin,
    }, (reason, activeId, type, phase) => pushSnapshot(reason, activeId, type, undefined, phase));
    const magnetPulledRobotIds = new Set();
    const magnetBlockedNotifiedRobotIds = new Set();
    const resolveRobotMagnets = (commandIndex) => resolveMagnets({
        walls: battle.walls,
        hazards: currentHazards,
        allRobots,
        coins: currentCoins,
        isTest,
        turnCount: battle.turnCount,
        gridSize: currentGridSize,
        coinsToWin: currentCoinsToWin,
    }, (reason, activeId, type, eventPhase, effect) => pushSnapshot(reason, activeId, type, commandIndex, eventPhase || "AFTER_ROBOT_COMMAND", effect), "AFTER_ROBOT_COMMAND", magnetPulledRobotIds, magnetBlockedNotifiedRobotIds);
    // Occupying a coin collects it, as the help text promises. This
    // covers coins that spawned under a robot or were left under one
    // by end-of-turn effects; preview uses this same code path, so
    // projection and execution agree.
    const collectOccupiedCoin = (robot, commandIndex) => {
        const idx = currentCoins.findIndex((c) => (0, exports.isSamePos)(c, robot.position));
        if (idx !== -1) {
            currentCoins.splice(idx, 1);
            robot.coins += 1;
            pushSnapshot("Coin Collected", robot.id, "COIN", commandIndex);
        }
    };
    for (const robot of allRobots)
        collectOccupiedCoin(robot);
    const executeCommand = (robot, cmd, commandIndex) => {
        if (robot.skipCommandFlag) {
            robot.skipCommandFlag = false;
            pushSnapshot("Skipped", robot.id, "SKIP", commandIndex);
            return;
        }
        if (cmd.type === types_1.CommandType.TURN_LEFT) {
            robot.facing = (robot.facing + 3) % 4;
            pushSnapshot("Turned Left", robot.id, cmd.type, commandIndex);
            collectOccupiedCoin(robot, commandIndex);
        }
        else if (cmd.type === types_1.CommandType.TURN_RIGHT) {
            robot.facing = (robot.facing + 1) % 4;
            pushSnapshot("Turned Right", robot.id, cmd.type, commandIndex);
            collectOccupiedCoin(robot, commandIndex);
        }
        else if (cmd.type === types_1.CommandType.MOVE_FORWARD) {
            const delta = exports.DIRECTIONS[robot.facing];
            processRobotMove(robot, { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy }, {
                walls: battle.walls,
                hazards: currentHazards,
                allRobots,
                coins: currentCoins,
                isTest,
                turnCount: battle.turnCount,
                gridSize: currentGridSize,
                coinsToWin: currentCoinsToWin,
            }, (reason, activeId, type, phase) => pushSnapshot(reason, activeId, type, commandIndex, phase || "ON_MOVE"));
        }
        else if (cmd.type === types_1.CommandType.STAY) {
            pushSnapshot("Stayed", robot.id, cmd.type, commandIndex);
            collectOccupiedCoin(robot, commandIndex);
        }
        else if ((0, specials_1.isSpecialMove)(cmd.type)) {
            executeSpecial(robot, cmd.type, commandIndex);
        }
    };
    // Timing semantics (also in Game Info / How to play):
    // - Turns are always interleaved: slot 1 for every robit in player
    //   order, then slot 2, and so on. Magnets act immediately after
    //   each command, but each robit can be pulled at most once per
    //   turn, so a pull never sticks it in place for the whole turn.
    // - Shield: up from when it resolves until end of turn, blocks
    //   exactly one hit (bullet, laser, blast, or mine), then drops.
    // - Shoot: temporal bullet. It enters the next tile immediately,
    //   then advances one tile at the start of each following round
    //   (including round 1 of later turns) until it hits a robit,
    //   a wall, or leaves the board. A robit moving onto a bullet's
    //   tile is also hit. The shooter's own bullet never hits them.
    // - Laser: instant beam across the whole line, done immediately.
    // - Mine: placed on your tile (not a coin spawner, one per tile).
    //   The next other robit to land there loses 1 coin; mine spent.
    //   Your own mine never triggers on you.
    // - Blast: 8 surrounding tiles, one fewer slot next turn.
    const hitWithCoinLoss = (target) => {
        if (target.shieldActive) {
            target.shieldActive = false;
            return "blocked";
        }
        target.coins = Math.max(0, target.coins - 1);
        return "hit";
    };
    const bulletEnterTile = (bullet, tile) => {
        // Returns true if the bullet is spent (hit/blocked/wall/edge).
        if (tile.x < 0 || tile.x >= currentGridSize || tile.y < 0 || tile.y >= currentGridSize) {
            return true;
        }
        if (battle.walls.some((w) => (0, exports.isSamePos)(w, tile)))
            return true;
        bullet.pos = { ...tile };
        const target = allRobots.find((r) => r.id !== bullet.ownerId && (0, exports.isSamePos)(r.position, tile));
        if (!target)
            return false;
        const result = hitWithCoinLoss(target);
        const owner = allRobots.find((r) => r.id === bullet.ownerId);
        pushSnapshot(result === "blocked"
            ? `${target.name}'s shield blocked ${owner?.name ?? "a"} bullet`
            : `${owner?.name ?? "A"} bullet hit ${target.name}: lost 1 coin`, bullet.ownerId, "BULLET", undefined, undefined, { kind: "BULLET", robotId: bullet.ownerId, from: { ...tile }, to: { ...tile },
            direction: bullet.direction, tiles: [{ ...tile }],
            hitIds: result === "hit" ? [target.id] : [],
            blockedIds: result === "blocked" ? [target.id] : [] });
        return true;
    };
    const advanceBullets = (commandIndex) => {
        const survivors = [];
        for (const bullet of currentBullets) {
            const from = { ...bullet.pos };
            const delta = exports.DIRECTIONS[bullet.direction];
            const next = { x: from.x + delta.dx, y: from.y + delta.dy };
            const spent = bulletEnterTile(bullet, next);
            if (!spent) {
                survivors.push(bullet);
                pushSnapshot(`Bullet advanced to column ${next.x + 1}, row ${next.y + 1}`, bullet.ownerId, "BULLET", commandIndex, undefined, { kind: "BULLET", robotId: bullet.ownerId, from, to: { ...next },
                    direction: bullet.direction, tiles: [{ ...next }], hitIds: [], blockedIds: [] });
            }
            else if (next.x >= 0 && next.x < currentGridSize && next.y >= 0 && next.y < currentGridSize
                && !allRobots.some((r) => r.id !== bullet.ownerId && (0, exports.isSamePos)(r.position, next))) {
                pushSnapshot(`Bullet stopped at column ${next.x + 1}, row ${next.y + 1}`, bullet.ownerId, "BULLET", commandIndex, undefined, { kind: "BULLET", robotId: bullet.ownerId, from, to: { ...next },
                    direction: bullet.direction, tiles: [{ ...next }], hitIds: [], blockedIds: [] });
            }
        }
        currentBullets = survivors;
    };
    // After any command, robits may have landed on mines or bullets
    // (movement, conveyors, magnets, and warps all count).
    const resolveLandings = (commandIndex) => {
        for (const robot of allRobots) {
            const mineIdx = currentMines.findIndex((m) => m.ownerId !== robot.id && (0, exports.isSamePos)(m.pos, robot.position));
            if (mineIdx !== -1) {
                const [mine] = currentMines.splice(mineIdx, 1);
                const result = hitWithCoinLoss(robot);
                pushSnapshot(result === "blocked"
                    ? `${robot.name}'s shield blocked a mine`
                    : `${robot.name} triggered a mine: lost 1 coin`, mine.ownerId, "MINE", commandIndex, undefined, { kind: "MINE", robotId: mine.ownerId, from: { ...mine.pos },
                    tiles: [{ ...mine.pos }],
                    hitIds: result === "hit" ? [robot.id] : [],
                    blockedIds: result === "blocked" ? [robot.id] : [] });
            }
            const bulletIdx = currentBullets.findIndex((b) => b.ownerId !== robot.id && (0, exports.isSamePos)(b.pos, robot.position));
            if (bulletIdx !== -1) {
                const [bullet] = currentBullets.splice(bulletIdx, 1);
                const result = hitWithCoinLoss(robot);
                pushSnapshot(result === "blocked"
                    ? `${robot.name}'s shield blocked a bullet`
                    : `${robot.name} ran into a bullet: lost 1 coin`, bullet.ownerId, "BULLET", commandIndex, undefined, { kind: "BULLET", robotId: bullet.ownerId, from: { ...bullet.pos }, to: { ...bullet.pos },
                    direction: bullet.direction, tiles: [{ ...bullet.pos }],
                    hitIds: result === "hit" ? [robot.id] : [],
                    blockedIds: result === "blocked" ? [robot.id] : [] });
            }
        }
    };
    const executeSpecial = (robot, type, commandIndex) => {
        if (!specialMoves.includes(type)) {
            pushSnapshot(`${type} is not enabled in this game`, robot.id, type, commandIndex);
            return;
        }
        if (type === types_1.CommandType.SHIELD) {
            robot.shieldActive = true;
            pushSnapshot(`${robot.name} raised Shield`, robot.id, type, commandIndex, undefined, {
                kind: "SHIELD", robotId: robot.id, from: { ...robot.position },
                tiles: [{ ...robot.position }], hitIds: [], blockedIds: [],
            });
            return;
        }
        if (type === types_1.CommandType.SHOOT) {
            const delta = exports.DIRECTIONS[robot.facing];
            const first = { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy };
            const bullet = {
                id: `bullet-${battle.turnCount}-${commandIndex}-${robot.id}`,
                ownerId: robot.id, pos: { ...robot.position }, direction: robot.facing,
            };
            const spent = bulletEnterTile(bullet, first);
            if (!spent)
                currentBullets.push(bullet);
            pushSnapshot(`${robot.name} shot ${exports.DIRECTIONS[robot.facing].name.toLowerCase()}`, robot.id, type, commandIndex, undefined, { kind: "SHOOT", robotId: robot.id, from: { ...robot.position }, to: first,
                direction: robot.facing, tiles: [first], hitIds: [], blockedIds: [] });
            return;
        }
        if (type === types_1.CommandType.LASER) {
            const delta = exports.DIRECTIONS[robot.facing];
            const tiles = [];
            let x = robot.position.x + delta.dx;
            let y = robot.position.y + delta.dy;
            while (x >= 0 && x < currentGridSize && y >= 0 && y < currentGridSize) {
                tiles.push({ x, y });
                x += delta.dx;
                y += delta.dy;
            }
            const hitIds = [];
            const blockedIds = [];
            const notes = [];
            for (const target of allRobots) {
                if (target.id === robot.id)
                    continue;
                if (!tiles.some((t) => (0, exports.isSamePos)(t, target.position)))
                    continue;
                if (hitWithCoinLoss(target) === "blocked") {
                    blockedIds.push(target.id);
                    notes.push(`${target.name}'s shield blocked it`);
                }
                else {
                    hitIds.push(target.id);
                    notes.push(`${target.name} lost 1 coin`);
                }
            }
            pushSnapshot(`${robot.name} fired Laser ${exports.DIRECTIONS[robot.facing].name.toLowerCase()}${notes.length ? `: ${notes.join(", ")}` : ", hitting no one"}`, robot.id, type, commandIndex, undefined, { kind: "LASER", robotId: robot.id, from: { ...robot.position },
                direction: robot.facing, tiles, hitIds, blockedIds });
            return;
        }
        if (type === types_1.CommandType.MINE) {
            const onSpawner = currentHazards.some((h) => h.type === "COIN_SPAWNER" && (0, exports.isSamePos)(h.pos, robot.position));
            const occupied = currentMines.some((m) => (0, exports.isSamePos)(m.pos, robot.position));
            if (onSpawner || occupied) {
                pushSnapshot(`${robot.name} could not place a mine here${onSpawner ? " (coin spawner)" : " (mine already there)"}`, robot.id, type, commandIndex, undefined, { kind: "MINE", robotId: robot.id, from: { ...robot.position },
                    tiles: [{ ...robot.position }], hitIds: [], blockedIds: [] });
                return;
            }
            currentMines.push({
                id: `mine-${battle.turnCount}-${commandIndex}-${robot.id}`,
                ownerId: robot.id, pos: { ...robot.position },
            });
            pushSnapshot(`${robot.name} placed a mine at column ${robot.position.x + 1}, row ${robot.position.y + 1}`, robot.id, type, commandIndex, undefined, { kind: "MINE", robotId: robot.id, from: { ...robot.position },
                tiles: [{ ...robot.position }], hitIds: [], blockedIds: [] });
            return;
        }
        // BLAST: all 8 surrounding tiles.
        const tiles = [];
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0)
                    continue;
                const tx = robot.position.x + dx;
                const ty = robot.position.y + dy;
                if (tx >= 0 && tx < currentGridSize && ty >= 0 && ty < currentGridSize) {
                    tiles.push({ x: tx, y: ty });
                }
            }
        }
        const hitIds = [];
        const blockedIds = [];
        const notes = [];
        for (const target of allRobots) {
            if (target.id === robot.id)
                continue;
            if (!tiles.some((t) => (0, exports.isSamePos)(t, target.position)))
                continue;
            if (target.shieldActive) {
                target.shieldActive = false;
                blockedIds.push(target.id);
                notes.push(`${target.name}'s shield blocked it`);
            }
            else {
                target.pendingMoveDrain = Math.min(exports.PLAYER_MAX_COMMANDS - 1, (target.pendingMoveDrain ?? 0) + 1);
                hitIds.push(target.id);
                notes.push(`${target.name} loses a slot next turn`);
            }
        }
        pushSnapshot(`${robot.name} blasted${notes.length ? `: ${notes.join(", ")}` : ", hitting no one"}`, robot.id, type, commandIndex, undefined, { kind: "BLAST", robotId: robot.id, from: { ...robot.position }, tiles, hitIds, blockedIds });
    };
    // 2. Interleaved execution: round = command slot. Bullets advance
    // at the start of each round (a bullet fired this round already
    // entered its first tile, so it first advances next round).
    for (let commandIndex = 0; commandIndex < exports.PLAYER_MAX_COMMANDS; commandIndex++) {
        if (allRobots.some((r) => r.coins >= currentCoinsToWin))
            break;
        advanceBullets(commandIndex);
        for (const robot of allRobots) {
            if (allRobots.some((r) => r.coins >= currentCoinsToWin))
                break;
            const cmd = allMoves[robot.id]?.[commandIndex];
            if (!cmd)
                continue;
            executeCommand(robot, cmd, commandIndex);
            if (!allRobots.some((r) => r.coins >= currentCoinsToWin)) {
                resolveRobotMagnets(commandIndex);
            }
            resolveLandings(commandIndex);
        }
    }
    // 4. End-of-turn cleanup (no global turn-end hazards remain).
    // Apply End-of-Turn Rules
    if (!allRobots.some((r) => r.coins >= currentCoinsToWin)) {
        applyEndOfTurnRules(allRobots, {
            walls: battle.walls,
            hazards: currentHazards,
            turnCount: battle.turnCount,
            coins: currentCoins,
            isTest,
            gridSize: currentGridSize,
            coinsToWin: currentCoinsToWin,
        }, (reason, activeId, type, phase) => pushSnapshot(reason, activeId, type, undefined, phase || "GLOBAL_TURN_END"));
    }
    resolveLandings(undefined);
    // Shields expire with the turn; blast drain becomes next turn's
    // reduced programming limit.
    for (const robot of allRobots) {
        robot.shieldActive = false;
        robot.drainedSlots = robot.pendingMoveDrain ?? 0;
        robot.pendingMoveDrain = 0;
    }
    const finalState = {
        ...battle,
        specialMoves,
        turnSequencing: "INTERLEAVED",
        bullets: currentBullets,
        mines: currentMines,
        playerRobot: pRobot,
        enemies: enemies,
        coins: currentCoins,
        hazards: currentHazards,
        phase: "PROGRAMMING",
        turn: types_1.Team.PLAYER,
        turnCount: battle.turnCount + 1,
        gridSize: currentGridSize,
        coinsToWin: currentCoinsToWin,
    };
    return { finalState, snapshots };
}
