"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isOccupiedByAnother = isOccupiedByAnother;
exports.processRobotMove = processRobotMove;
exports.resolveInstantHazards = resolveInstantHazards;
exports.applyEndOfTurnRules = applyEndOfTurnRules;
const constants_1 = require("../../constants");
/**
 * Basic collision check.
 */
function isOccupiedByAnother(pos, currentRobotId, allRobots) {
    return allRobots.some((r) => r.id !== currentRobotId && (0, constants_1.isSamePos)(r.position, pos));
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
    const { walls, hazards, allRobots, coins, isTest } = gameState;
    const nextPos = { ...targetPos };
    // 1. Initial Collision & Wall Check
    const isWall = walls.some((w) => (0, constants_1.isSamePos)(w, nextPos));
    const isOccupied = isOccupiedByAnother(nextPos, robot.id, allRobots);
    const inBounds = nextPos.x >= 0 &&
        nextPos.x < constants_1.GRID_SIZE &&
        nextPos.y >= 0 &&
        nextPos.y < constants_1.GRID_SIZE;
    if (!inBounds || isWall || isOccupied) {
        console.log(`[RULES] Move BLOCKED for ${robot.name}: target ${nextPos.x},${nextPos.y}. InBounds: ${inBounds}, Wall: ${isWall}, Occupied: ${isOccupied}`);
        return { success: false };
    }
    robot.position = nextPos;
    console.log(`[RULES] ${robot.name} moved to ${robot.position.x},${robot.position.y}`);
    onSnapshot(`Moved to ${robot.position.x},${robot.position.y}`, robot.id, "MOVE");
    // Helper to collect coins at current position
    const collectCoin = () => {
        const coinIdx = coins.findIndex((c) => (0, constants_1.isSamePos)(c, robot.position));
        if (coinIdx !== -1) {
            robot.coins += 1;
            coins.splice(coinIdx, 1);
            onSnapshot(`Collected Coin`, robot.id, "COIN");
            return true;
        }
        return false;
    };
    // Initial Move Collection
    collectCoin();
    resolveInstantHazards(robot, gameState, onSnapshot);
    // 4. Instant Shock
    const shock = hazards.find((h) => (0, constants_1.isSamePos)(h.pos, robot.position) && h.type === "SHOCK");
    if (shock) {
        robot.skipCommandFlag = true;
        onSnapshot(`System Shock`, robot.id, "SHOCK");
    }
    return { success: true };
}
/**
 * Recursively resolves instant hazards (Conveyors, Slicks, Warps, Instant Rotators).
 */
function resolveInstantHazards(robot, gameState, onSnapshot) {
    const { walls, hazards, allRobots, coins, isTest } = gameState;
    // Helper to collect coins at current position
    const collectCoin = () => {
        const coinIdx = coins.findIndex((c) => (0, constants_1.isSamePos)(c, robot.position));
        if (coinIdx !== -1) {
            robot.coins += 1;
            coins.splice(coinIdx, 1);
            onSnapshot(`Collected Coin`, robot.id, "COIN");
            return true;
        }
        return false;
    };
    let loopCount = 0;
    while (loopCount < constants_1.GRID_SIZE * 2) {
        let changedStateThisIteration = false; // Tracks state changes within this iteration of the while loop
        const instantHazardsOnTile = hazards.filter((h) => (0, constants_1.isSamePos)(h.pos, robot.position) &&
            (h.type === "CONVEYOR" ||
                h.type === "EXPRESS_CONVEYOR" ||
                h.type === "SLICK" ||
                h.type === "WARP" ||
                h.type === "INSTANT_ROTATOR_CW" ||
                h.type === "INSTANT_ROTATOR_CCW"));
        if (instantHazardsOnTile.length === 0)
            break; // No instant hazards on current tile, break out
        for (const hazard of instantHazardsOnTile) {
            if (hazard.type === "CONVEYOR" || hazard.type === "EXPRESS_CONVEYOR") {
                const currentDir = hazard.dir;
                let distanceToMove = hazard.type === "EXPRESS_CONVEYOR" ? 2 : 1;
                // LOOK AHEAD FIX: Check the IMMEDIATELY adjacent tile (T1) for interactions.
                const t1Pos = {
                    x: robot.position.x + constants_1.DIRECTIONS[currentDir].dx,
                    y: robot.position.y + constants_1.DIRECTIONS[currentDir].dy,
                };
                const t1Hazard = hazards.find((h) => (0, constants_1.isSamePos)(h.pos, t1Pos));
                if (t1Hazard &&
                    (t1Hazard.type === "CONVEYOR" || t1Hazard.type === "EXPRESS_CONVEYOR")) {
                    if (t1Hazard.dir === currentDir) {
                        distanceToMove = 1 + (t1Hazard.type === "EXPRESS_CONVEYOR" ? 2 : 1);
                    }
                    else if ((t1Hazard.dir + 2) % 4 === currentDir) {
                        distanceToMove = Math.max(0, distanceToMove - (t1Hazard.type === "EXPRESS_CONVEYOR" ? 2 : 1));
                    }
                    else {
                        distanceToMove = 1;
                        // This logic allows other hazards on the tile to potentially affect the robot.
                    }
                }
                for (let i = 0; i < distanceToMove; i++) {
                    const originalPos = { ...robot.position };
                    const delta = constants_1.DIRECTIONS[currentDir];
                    const cTarget = {
                        x: robot.position.x + delta.dx,
                        y: robot.position.y + delta.dy,
                    };
                    if (cTarget.x >= 0 &&
                        cTarget.x < constants_1.GRID_SIZE &&
                        cTarget.y >= 0 &&
                        cTarget.y < constants_1.GRID_SIZE &&
                        !walls.some((w) => (0, constants_1.isSamePos)(w, cTarget)) &&
                        !isOccupiedByAnother(cTarget, robot.id, allRobots)) {
                        robot.position = cTarget;
                        changedStateThisIteration = true;
                        onSnapshot(`Conveyor Slide`, robot.id, "CONVEYOR");
                        collectCoin();
                    }
                    else {
                        // If collision or wall, stop conveyor movement
                        if (!(0, constants_1.isSamePos)(originalPos, robot.position)) {
                            // Only break the conveyor's movement sequence if some movement occurred
                            // and then was blocked.
                        }
                        break; // Break out of this conveyor's for loop
                    }
                }
            }
            else if (hazard.type === "SLICK") {
                const originalPos = { ...robot.position };
                const delta = constants_1.DIRECTIONS[robot.facing];
                const sTarget = {
                    x: robot.position.x + delta.dx,
                    y: robot.position.y + delta.dy,
                };
                if (sTarget.x >= 0 &&
                    sTarget.x < constants_1.GRID_SIZE &&
                    sTarget.y >= 0 &&
                    sTarget.y < constants_1.GRID_SIZE &&
                    !walls.some((w) => (0, constants_1.isSamePos)(w, sTarget)) &&
                    !isOccupiedByAnother(sTarget, robot.id, allRobots)) {
                    robot.position = sTarget;
                    changedStateThisIteration = true;
                    onSnapshot(`Oil Slide`, robot.id, "SLICK");
                    collectCoin();
                }
            }
            else if (hazard.type === "WARP") {
                const availableWarps = hazards.filter((h) => h.type === "WARP" &&
                    !(0, constants_1.isSamePos)(h.pos, robot.position) &&
                    !allRobots.some((r) => (0, constants_1.isSamePos)(r.position, h.pos)));
                if (availableWarps.length > 0) {
                    const destination = isTest
                        ? availableWarps[0]
                        : availableWarps[Math.floor(Math.random() * availableWarps.length)];
                    const originalPos = { ...robot.position };
                    robot.position = { ...destination.pos };
                    onSnapshot(`Teleported`, robot.id, "WARP");
                    collectCoin();
                    if (!(0, constants_1.isSamePos)(originalPos, robot.position)) {
                        changedStateThisIteration = true;
                        // After a warp, we consider this recursive instant hazard resolution complete.
                        // The robot has warped; any new hazards at the destination will be processed
                        // in subsequent game steps (e.g., next turn or next command).
                        loopCount = constants_1.GRID_SIZE * 2; // Force break out of the while loop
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
                    onSnapshot(`Instant Rotate CW`, robot.id, "ROTATOR");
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
                    onSnapshot(`Instant Rotate CCW`, robot.id, "ROTATOR");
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
        const idx = coins.findIndex((c) => (0, constants_1.isSamePos)(c, robot.position));
        if (idx !== -1) {
            robot.coins += 1;
            coins.splice(idx, 1);
            onSnapshot(`Collected Coin`, robot.id, "COIN");
        }
    };
    // 1. Pushers
    for (const robot of robots) {
        const h = hazards.find((h) => (0, constants_1.isSamePos)(h.pos, robot.position) && h.type === "PUSHER");
        if (h) {
            const delta = constants_1.DIRECTIONS[h.dir];
            const pTarget = {
                x: robot.position.x + delta.dx,
                y: robot.position.y + delta.dy,
            };
            if (pTarget.x >= 0 &&
                pTarget.x < constants_1.GRID_SIZE &&
                pTarget.y >= 0 &&
                pTarget.y < constants_1.GRID_SIZE &&
                !walls.some((w) => (0, constants_1.isSamePos)(w, pTarget)) &&
                !robots.some((r) => (0, constants_1.isSamePos)(r.position, pTarget))) {
                robot.position = pTarget;
                onSnapshot(`Environment: PUSHER`, robot.id, "PUSHER");
                collectForRobot(robot);
                resolveInstantHazards(robot, { ...gameState, allRobots: robots }, onSnapshot);
            }
        }
    }
    // 2. Rotators
    for (const robot of robots) {
        const h = hazards.find((h) => (0, constants_1.isSamePos)(h.pos, robot.position) &&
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
            onSnapshot(`Environment: ROTATOR`, robot.id, "ROTATOR");
        }
    }
    // 3. Scramblers
    for (const robot of robots) {
        const h = hazards.find((h) => (0, constants_1.isSamePos)(h.pos, robot.position) && h.type === "SCRAMBLER");
        if (h) {
            robot.facing = isTest
                ? ((robot.facing + 1) % 4)
                : Math.floor(Math.random() * 4);
            onSnapshot(`Environment: SCRAMBLER`, robot.id, "SCRAMBLER");
        }
    }
    // 4. Magnets (Global Pull)
    const magnets = hazards.filter((h) => h.type === "MAGNET");
    magnets.forEach((magnet) => {
        robots.forEach((robot) => {
            const dx = magnet.pos.x - robot.position.x;
            const dy = magnet.pos.y - robot.position.y;
            if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && (dx !== 0 || dy !== 0)) {
                if (!robots.some((r) => (0, constants_1.isSamePos)(r.position, magnet.pos)) &&
                    !walls.some((w) => (0, constants_1.isSamePos)(w, magnet.pos))) {
                    robot.position = { ...magnet.pos };
                    onSnapshot(`Magnet Pull`, robot.id, "MAGNET");
                    collectForRobot(robot);
                    resolveInstantHazards(robot, { ...gameState, allRobots: robots }, onSnapshot);
                }
            }
        });
    });
    // 5. Coin Spawners
    const nextTurn = turnCount + 1;
    let spawned = false;
    hazards.forEach((h) => {
        if (h.type === "COIN_SPAWNER" && h.interval) {
            // Initialize state if missing
            if (h.nextSpawnTurn === undefined) {
                h.nextSpawnTurn = nextTurn + h.interval - (nextTurn % h.interval);
                // Fix: If nextTurn % interval is 0, we spawn NOW?
                // If using modulo logic previously: spawn when nextTurn % interval === 0.
                // So default nextSpawnTurn should be the next multiple of interval.
                if (nextTurn % h.interval === 0)
                    h.nextSpawnTurn = nextTurn;
            }
            const isOccupied = robots.some((r) => (0, constants_1.isSamePos)(r.position, h.pos));
            const hasCoin = coins.some((c) => (0, constants_1.isSamePos)(c, h.pos));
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
                            const robot = robots.find((r) => (0, constants_1.isSamePos)(r.position, h.pos));
                            if (robot) {
                                robot.coins += 1;
                                onSnapshot(`Spawn Collect`, robot.id, "COIN");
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
                    else {
                        // Coin exists, postpone spawn turn check until coin is gone?
                        // Or just wait. nextSpawnTurn stays passed.
                        // effectively waiting for coin to be cleared.
                        // Once coin is cleared, nextTurn >= nextSpawnTurn is still true.
                        // So it will spawn immediately next turn.
                        // This seems correct (spawner is "charged").
                    }
                }
            }
        }
    });
    if (spawned)
        onSnapshot("Spawned Coins", undefined, "SPAWN");
}
