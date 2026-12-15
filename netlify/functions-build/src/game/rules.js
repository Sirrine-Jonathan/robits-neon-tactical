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
// src/game/rules.ts
const types_1 = require("../types");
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
    console.log(`[RULES] processRobotMove START for ${robot.id} (${robot.name}). Current: ${robot.position.x},${robot.position.y}. Target: ${targetPos.x},${targetPos.y}. SkipFlag: ${robot.skipCommandFlag}`);
    if (robot.skipCommandFlag) {
        console.log(`[RULES] Skipping move for robot ${robot.id} at ${robot.position.x},${robot.position.y}`);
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
        console.log(`[RULES] Move BLOCKED for ${robot.name}: target ${nextPos.x},${nextPos.y}. InBounds: ${inBounds}, Wall: ${isWall}, Occupied: ${isOccupied}`);
        return { success: false };
    }
    const prevPos = { ...robot.position };
    robot.position = nextPos;
    console.log(`[RULES] ${robot.name} moved to ${robot.position.x},${robot.position.y}`);
    onSnapshot(`Moved to ${robot.position.x},${robot.position.y}`, robot.id, "MOVE");
    checkSpawnerVacated(prevPos, hazards, allRobots, turnCount);
    // Helper to collect coins at current position
    const collectCoin = () => {
        const coinIdx = coins.findIndex((c) => (0, exports.isSamePos)(c, robot.position));
        if (coinIdx !== -1) {
            robot.coins += 1;
            coins.splice(coinIdx, 1);
            onSnapshot(`Collected Coin`, robot.id, "COIN");
            // If coin was on a spawner, set spawner to wait for robot to leave
            const spawner = hazards.find((h) => h.type === "COIN_SPAWNER" && (0, exports.isSamePos)(h.pos, robot.position));
            if (spawner) {
                spawner.waitingForClear = true;
            }
            return true;
        }
        return false;
    };
    // Initial Move Collection
    collectCoin();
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
function checkSpawnerVacated(pos, hazards, allRobots, turnCount) {
    const spawner = hazards.find((h) => h.type === "COIN_SPAWNER" && (0, exports.isSamePos)(h.pos, pos));
    if (spawner && spawner.waitingForClear) {
        const isOccupied = allRobots.some((r) => (0, exports.isSamePos)(r.position, pos));
        if (!isOccupied) {
            spawner.waitingForClear = false;
            spawner.nextSpawnTurn = turnCount + (spawner.interval || 0);
        }
    }
}
/**
 * Recursively resolves instant hazards (Conveyors, Slicks, Warps, Instant Rotators).
 */
function resolveInstantHazards(robot, gameState, onSnapshot, incomingDirection, phase = "ON_MOVE") {
    const { walls, hazards, allRobots, coins, isTest, turnCount, gridSize } = gameState;
    const currentGridSize = gridSize || exports.GRID_SIZE;
    // Helper to collect coins at current position
    const collectCoin = () => {
        const coinIdx = coins.findIndex((c) => (0, exports.isSamePos)(c, robot.position));
        if (coinIdx !== -1) {
            robot.coins += 1;
            coins.splice(coinIdx, 1);
            onSnapshot(`Collected Coin`, robot.id, "COIN", phase);
            // If coin was on a spawner, set spawner to wait for robot to leave
            const spawner = hazards.find((h) => h.type === "COIN_SPAWNER" && (0, exports.isSamePos)(h.pos, robot.position));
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
        const instantHazardsOnTile = hazards.filter((h) => (0, exports.isSamePos)(h.pos, robot.position) &&
            (h.type === "CONVEYOR" ||
                h.type === "SLICK" ||
                h.type === "WARP" ||
                h.type === "INSTANT_ROTATOR_CW" ||
                h.type === "INSTANT_ROTATOR_CCW"));
        if (instantHazardsOnTile.length === 0)
            break; // No instant hazards on current tile, break out
        for (const hazard of instantHazardsOnTile) {
            if (hazard.type === "CONVEYOR") {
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
                    if (cTarget.x >= 0 &&
                        cTarget.x < currentGridSize &&
                        cTarget.y >= 0 &&
                        cTarget.y < currentGridSize &&
                        !walls.some((w) => (0, exports.isSamePos)(w, cTarget)) &&
                        !isOccupiedByAnother(cTarget, robot.id, allRobots)) {
                        robot.position = cTarget;
                        changedStateThisIteration = true;
                        onSnapshot(`Conveyor Slide`, robot.id, "CONVEYOR", phase);
                        checkSpawnerVacated(originalPos, hazards, allRobots, turnCount);
                        collectCoin();
                        currentMomentum = currentDir;
                    }
                    else {
                        // If collision or wall, stop conveyor movement
                        if (!(0, exports.isSamePos)(originalPos, robot.position)) {
                            // Only break the conveyor's movement sequence if some movement occurred
                            // and then was blocked.
                        }
                        break; // Break out of this conveyor's for loop
                    }
                }
            }
            else if (hazard.type === "SLICK") {
                const originalPos = { ...robot.position };
                // Use momentum if available, otherwise fallback to facing
                const slideDir = currentMomentum !== undefined ? currentMomentum : robot.facing;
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
                    changedStateThisIteration = true;
                    onSnapshot(`Oil Slide`, robot.id, "SLICK", phase);
                    checkSpawnerVacated(originalPos, hazards, allRobots, turnCount);
                    collectCoin();
                    currentMomentum = slideDir;
                }
            }
            else if (hazard.type === "WARP") {
                const availableWarps = hazards.filter((h) => h.type === "WARP" &&
                    !(0, exports.isSamePos)(h.pos, robot.position) &&
                    !allRobots.some((r) => (0, exports.isSamePos)(r.position, h.pos)));
                if (availableWarps.length > 0) {
                    const destination = isTest
                        ? availableWarps[0]
                        : availableWarps[Math.floor(Math.random() * availableWarps.length)];
                    const originalPos = { ...robot.position };
                    robot.position = { ...destination.pos };
                    onSnapshot(`Teleported`, robot.id, "WARP", phase);
                    checkSpawnerVacated(originalPos, hazards, allRobots, turnCount);
                    collectCoin();
                    currentMomentum = undefined;
                    if (!(0, exports.isSamePos)(originalPos, robot.position)) {
                        changedStateThisIteration = true;
                        // After a warp, we consider this recursive instant hazard resolution complete.
                        // The robot has warped; any new hazards at the destination will be processed
                        // in subsequent game steps (e.g., next turn or next command).
                        loopCount = currentGridSize * 2; // Force break out of the while loop
                        break; // Break out of the 'for (const hazard of instantHazardsOnTile)' loop
                    }
                }
            }
            else if (hazard.type === "INSTANT_ROTATOR_CW") {
                const originalFacing = robot.facing;
                robot.facing = (robot.facing + 1) % 4;
                // mark this false always, because letting it be true means that the same rotation
                // will take effect over and over
                changedStateThisIteration = false;
                if (originalFacing !== robot.facing) {
                    onSnapshot(`Instant Rotate CW`, robot.id, "ROTATOR", phase);
                }
                collectCoin(); // Check for coin after rotation (position didn't change, but facing did)
            }
            else if (hazard.type === "INSTANT_ROTATOR_CCW") {
                const originalFacing = robot.facing;
                robot.facing = (robot.facing + 3) % 4;
                // mark this false always, because letting it be true means that the same rotation
                // will take effect over and over
                changedStateThisIteration = false;
                if (originalFacing !== robot.facing) {
                    onSnapshot(`Instant Rotate CCW`, robot.id, "ROTATOR", phase);
                }
                collectCoin(); // Check for coin after rotation
            }
        } // End of for (const hazard of instantHazardsOnTile)
        if (!changedStateThisIteration)
            break; // If no state change after processing all hazards on tile, no more recursive effects
        loopCount++;
    }
}
/**
 * Resolves Magnet hazards.
 * Called at the configured turn-sequencing boundary.
 */
function resolveMagnets(gameState, onSnapshot, phase = "AFTER_ROBOT_SEQUENCE") {
    const { walls, hazards, allRobots, coins, turnCount } = gameState;
    const magnets = hazards.filter((h) => h.type === "MAGNET");
    // Helper to collect coins
    const collectForRobot = (robot) => {
        const idx = coins.findIndex((c) => (0, exports.isSamePos)(c, robot.position));
        if (idx !== -1) {
            robot.coins += 1;
            coins.splice(idx, 1);
            onSnapshot(`Collected Coin`, robot.id, "COIN", phase);
            // If coin was on a spawner, set spawner to wait for robot to leave
            const spawner = hazards.find((h) => h.type === "COIN_SPAWNER" && (0, exports.isSamePos)(h.pos, robot.position));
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
                if (!allRobots.some((r) => (0, exports.isSamePos)(r.position, magnet.pos)) &&
                    !walls.some((w) => (0, exports.isSamePos)(w, magnet.pos))) {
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
function applyEndOfTurnRules(robots, gameState, onSnapshot) {
    const { walls, hazards, turnCount, coins, isTest } = gameState;
    console.log(`[RULES] applyEndOfTurnRules START for turn ${turnCount}. Robots: ${robots
        .map((r) => `${r.id}:${r.position.x},${r.position.y}`)
        .join(" | ")}`);
    // 0. Reset ephemeral status flags (e.g. Shock)
    for (const robot of robots) {
        if (robot.skipCommandFlag) {
            console.log(`[RULES] Resetting skipCommandFlag for ${robot.id} at end of turn.`);
            robot.skipCommandFlag = false;
        }
    }
    // Helper to collect coins
    const collectForRobot = (robot) => {
        const idx = coins.findIndex((c) => (0, exports.isSamePos)(c, robot.position));
        if (idx !== -1) {
            robot.coins += 1;
            coins.splice(idx, 1);
            onSnapshot(`Collected Coin`, robot.id, "COIN", "GLOBAL_TURN_END");
            // If coin was on a spawner, set spawner to wait for robot to leave
            const spawner = hazards.find((h) => h.type === "COIN_SPAWNER" && (0, exports.isSamePos)(h.pos, robot.position));
            if (spawner) {
                spawner.waitingForClear = true;
            }
        }
    };
    // 1. Pushers
    for (const robot of robots) {
        const h = hazards.find((h) => (0, exports.isSamePos)(h.pos, robot.position) && h.type === "PUSHER");
        if (h) {
            const delta = exports.DIRECTIONS[h.dir];
            const pTarget = {
                x: robot.position.x + delta.dx,
                y: robot.position.y + delta.dy,
            };
            const { gridSize } = gameState;
            const currentGridSize = gridSize || exports.GRID_SIZE;
            if (pTarget.x >= 0 &&
                pTarget.x < currentGridSize &&
                pTarget.y >= 0 &&
                pTarget.y < currentGridSize &&
                !walls.some((w) => (0, exports.isSamePos)(w, pTarget)) &&
                !robots.some((r) => (0, exports.isSamePos)(r.position, pTarget))) {
                robot.position = pTarget;
                onSnapshot(`Environment: PUSHER`, robot.id, "PUSHER", "GLOBAL_TURN_END");
                collectForRobot(robot);
                resolveInstantHazards(robot, { ...gameState, allRobots: robots }, onSnapshot, h.dir, // Pass pusher direction
                "GLOBAL_TURN_END");
            }
        }
    }
    // 2. Rotators
    for (const robot of robots) {
        const h = hazards.find((h) => (0, exports.isSamePos)(h.pos, robot.position) &&
            (h.type === "ROTATOR" ||
                h.type === "ROTATOR_CW" ||
                h.type === "ROTATOR_CCW"));
        if (h) {
            if (h.type === "ROTATOR_CW" || (h.type === "ROTATOR" && h.clockwise)) {
                robot.facing = (robot.facing + 1) % 4;
            }
            else {
                robot.facing = (robot.facing + 3) % 4;
            }
            onSnapshot(`Environment: ROTATOR`, robot.id, "ROTATOR", "GLOBAL_TURN_END");
        }
    }
    // 3. Scramblers
    for (const robot of robots) {
        const h = hazards.find((h) => (0, exports.isSamePos)(h.pos, robot.position) && h.type === "SCRAMBLER");
        if (h) {
            robot.facing = isTest
                ? ((robot.facing + 1) % 4)
                : Math.floor(Math.random() * 4);
            onSnapshot(`Environment: SCRAMBLER`, robot.id, "SCRAMBLER", "GLOBAL_TURN_END");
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
                    if (!hasCoin) {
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
function executeTurn(battle, allMoves, isTest = false, sequencingMode = battle.turnSequencing || "SEQUENTIAL") {
    const snapshots = [];
    // Local mutable state for simulation
    let pRobot = { ...battle.playerRobot };
    let enemies = battle.enemies.map((e) => ({ ...e }));
    let currentCoins = [...battle.coins];
    let currentHazards = battle.hazards.map((h) => ({ ...h }));
    const allRobots = [pRobot, ...enemies];
    const currentGridSize = battle.gridSize || exports.GRID_SIZE;
    const currentCoinsToWin = battle.coinsToWin || exports.COINS_TO_WIN;
    const pushSnapshot = (reason, activeId, type, cmdIdx, phase) => {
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
    updateSpawners({
        hazards: currentHazards,
        robots: allRobots,
        coins: currentCoins,
        turnCount: battle.turnCount,
        gridSize: currentGridSize,
        coinsToWin: currentCoinsToWin,
    }, (reason, activeId, type, phase) => pushSnapshot(reason, activeId, type, undefined, phase));
    const resolveRobotMagnets = (phase) => resolveMagnets({
        walls: battle.walls,
        hazards: currentHazards,
        allRobots,
        coins: currentCoins,
        isTest,
        turnCount: battle.turnCount,
        gridSize: currentGridSize,
        coinsToWin: currentCoinsToWin,
    }, (reason, activeId, type, eventPhase) => pushSnapshot(reason, activeId, type, undefined, eventPhase || phase), phase);
    const executeCommand = (robot, cmd, commandIndex) => {
        if (robot.skipCommandFlag) {
            robot.skipCommandFlag = false;
            pushSnapshot("Skipped", robot.id, "SKIP", commandIndex);
            return;
        }
        if (cmd.type === types_1.CommandType.TURN_LEFT) {
            robot.facing = (robot.facing + 3) % 4;
            pushSnapshot("Turned Left", robot.id, cmd.type, commandIndex);
        }
        else if (cmd.type === types_1.CommandType.TURN_RIGHT) {
            robot.facing = (robot.facing + 1) % 4;
            pushSnapshot("Turned Right", robot.id, cmd.type, commandIndex);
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
        }
    };
    // 2. Execute Robot Commands
    if (sequencingMode === "INTERLEAVED") {
        for (let commandIndex = 0; commandIndex < exports.PLAYER_MAX_COMMANDS; commandIndex++) {
            for (const robot of allRobots) {
                if (allRobots.some((r) => r.coins >= currentCoinsToWin))
                    break;
                const cmd = allMoves[robot.id]?.[commandIndex];
                if (!cmd)
                    continue;
                executeCommand(robot, cmd, commandIndex);
                resolveRobotMagnets("AFTER_ROBOT_COMMAND");
            }
            if (allRobots.some((r) => r.coins >= currentCoinsToWin))
                break;
        }
    }
    else {
        for (const robot of allRobots) {
            if (allRobots.some((r) => r.coins >= currentCoinsToWin))
                break;
            const robotMoves = allMoves[robot.id] || [];
            for (let m = 0; m < exports.PLAYER_MAX_COMMANDS; m++) {
                const cmd = robotMoves[m];
                if (!cmd)
                    continue;
                executeCommand(robot, cmd, m);
                if (allRobots.some((r) => r.coins >= currentCoinsToWin))
                    break;
            }
            // 3. Resolve Magnets after each robot's sequence
            resolveRobotMagnets("AFTER_ROBOT_SEQUENCE");
        }
    }
    // 4. Apply End-of-Turn Rules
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
    const finalState = {
        ...battle,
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
