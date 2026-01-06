import { DIRECTIONS, isSamePos, GRID_SIZE } from "../../constants";
/**
 * Basic collision check.
 */
export function isOccupiedByAnother(pos, currentRobotId, allRobots) {
    return allRobots.some(r => r.id !== currentRobotId && isSamePos(r.position, pos));
}
/**
 * The core movement and instant-hazard resolution loop.
 */
export function processRobotMove(robot, targetPos, gameState, onSnapshot) {
    if (robot.skipCommandFlag) {
        robot.skipCommandFlag = false;
        onSnapshot(`Skipped`, robot.id, "SKIP");
        return { success: true, collected: 0 };
    }
    const { walls, hazards, allRobots, coins, isTest } = gameState;
    const nextPos = { ...targetPos };
    // 1. Initial Collision & Wall Check
    const isWall = walls.some(w => isSamePos(w, nextPos));
    const isOccupied = isOccupiedByAnother(nextPos, robot.id, allRobots);
    const inBounds = nextPos.x >= 0 && nextPos.x < GRID_SIZE && nextPos.y >= 0 && nextPos.y < GRID_SIZE;
    if (!inBounds || isWall || isOccupied) {
        return { success: false, collected: 0 };
    }
    robot.position = nextPos;
    onSnapshot(`Moved to ${robot.position.x},${robot.position.y}`, robot.id, "MOVE");
    // 2. Instant Hazards Recursive Loop (Conveyor, Slick, Warp)
    let loopCount = 0;
    let totalCollected = 0;
    while (loopCount < GRID_SIZE * 2) {
        const hazard = hazards.find(h => isSamePos(h.pos, robot.position));
        if (!hazard)
            break;
        let movedThisCycle = false;
        if (hazard.type === "CONVEYOR" || hazard.type === "EXPRESS_CONVEYOR") {
            const maxMoves = hazard.type === "EXPRESS_CONVEYOR" ? 2 : 1;
            for (let i = 0; i < maxMoves; i++) {
                const delta = DIRECTIONS[hazard.dir!] || DIRECTIONS[0];
                const cTarget = { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy };
                if (cTarget.x >= 0 && cTarget.x < GRID_SIZE && cTarget.y >= 0 && cTarget.y < GRID_SIZE &&
                    !walls.some(w => isSamePos(w, cTarget)) && !isOccupiedByAnother(cTarget, robot.id, allRobots)) {
                    robot.position = cTarget;
                    movedThisCycle = true;
                    onSnapshot(`Conveyor Slide`, robot.id, "CONVEYOR");
                }
                else
                    break;
            }
        }
        else if (hazard.type === "SLICK") {
            const delta = DIRECTIONS[robot.facing];
            const sTarget = { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy };
            if (sTarget.x >= 0 && sTarget.x < GRID_SIZE && sTarget.y >= 0 && sTarget.y < GRID_SIZE &&
                !walls.some(w => isSamePos(w, sTarget)) && !isOccupiedByAnother(sTarget, robot.id, allRobots)) {
                robot.position = sTarget;
                movedThisCycle = true;
                onSnapshot(`Oil Slide`, robot.id, "SLICK");
            }
        }
        else if (hazard.type === "WARP") {
            const availableWarps = hazards.filter(h => h.type === "WARP" && !isSamePos(h.pos, robot.position) && !allRobots.some(r => isSamePos(r.position, h.pos)));
            if (availableWarps.length > 0) {
                const destination = isTest ? availableWarps[0] : availableWarps[Math.floor(Math.random() * availableWarps.length)];
                robot.position = { ...destination.pos };
                movedThisCycle = true;
                onSnapshot(`Teleported`, robot.id, "WARP");
                break; // Consumption: Stop evaluation for this move cycle after warping
            }
        }
        if (!movedThisCycle)
            break;
        loopCount++;
    }
    // 3. Post-move Coin Collection
    const coinIdx = coins.findIndex(c => isSamePos(c, robot.position));
    if (coinIdx !== -1) {
        robot.coins += 1;
        coins.splice(coinIdx, 1);
        totalCollected = 1;
        onSnapshot(`Collected Coin`, robot.id, "COIN");
    }
    // 4. Instant Shock
    const shock = hazards.find(h => isSamePos(h.pos, robot.position) && h.type === "SHOCK");
    if (shock) {
        robot.skipCommandFlag = true;
        onSnapshot(`System Shock`, robot.id, "SHOCK");
    }
    return { success: true, collected: totalCollected };
}
/**
 * Handles end-of-turn global and positional hazards.
 */
export function applyEndOfTurnRules(robots, gameState, onSnapshot) {
    const { walls, hazards, turnCount, coins, isTest } = gameState;
    // 1. Magnet Pulls (Global)
    const magnets = hazards.filter(h => h.type === "MAGNET");
    magnets.forEach(magnet => {
        robots.forEach(robot => {
            const dx = magnet.pos.x - robot.position.x;
            const dy = magnet.pos.y - robot.position.y;
            if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && (dx !== 0 || dy !== 0)) {
                if (!robots.some(r => isSamePos(r.position, magnet.pos)) && !walls.some(w => isSamePos(w, magnet.pos))) {
                    robot.position = { ...magnet.pos };
                    onSnapshot(`Magnet Pull`, robot.id, "MAGNET");
                }
            }
        });
    });
    // 2. Positional Hazards
    for (const robot of robots) {
        const h = hazards.find(h => isSamePos(h.pos, robot.position));
        if (!h)
            continue;
        let affected = false;
        if (h.type === "ROTATOR_CW" || (h.type === "ROTATOR" && h.clockwise)) {
            robot.facing = (robot.facing + 1) % 4;
            affected = true;
        }
        else if (h.type === "ROTATOR_CCW" || (h.type === "ROTATOR" && h.clockwise === false)) {
            robot.facing = (robot.facing + 3) % 4;
            affected = true;
        }
        else if (h.type === "SCRAMBLER") {
            robot.facing = isTest ? ((robot.facing + 1) % 4) : Math.floor(Math.random() * 4);
            affected = true;
        }
        else if (h.type === "PUSHER") {
            const delta = DIRECTIONS[h.dir!] || DIRECTIONS[0];
            const pTarget = { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy };
            if (pTarget.x >= 0 && pTarget.x < GRID_SIZE && pTarget.y >= 0 && pTarget.y < GRID_SIZE &&
                !walls.some(w => isSamePos(w, pTarget)) && !robots.some(r => isSamePos(r.position, pTarget))) {
                robot.position = pTarget;
                affected = true;
            }
        }
        if (affected)
            onSnapshot(`Environment: ${h.type}`, robot.id, h.type);
    }
    // 3. Coin Spawners
    const nextTurn = turnCount + 1;
    let spawned = false;
    hazards.forEach(h => {
        if (h.type === "COIN_SPAWNER" && h.interval && nextTurn % h.interval === 0) {
            if (!coins.some(c => isSamePos(c, h.pos))) {
                coins.push({ ...h.pos });
                spawned = true;
            }
        }
    });
    if (spawned)
        onSnapshot("Spawned Coins", undefined, "SPAWN");
}
