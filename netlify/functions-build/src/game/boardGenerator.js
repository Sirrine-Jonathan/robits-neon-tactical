"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateBoardElements = void 0;
// src/game/boardGenerator.ts
const types_1 = require("../../types");
const constants_1 = require("../../constants");
const generateBoardElements = (isTest = false) => {
    const walls = [];
    const coins = [];
    const hazards = [];
    const robotStarts = [
        { x: 0, y: 0 },
        { x: constants_1.GRID_SIZE - 1, y: 0 },
        { x: 0, y: constants_1.GRID_SIZE - 1 },
        { x: constants_1.GRID_SIZE - 1, y: constants_1.GRID_SIZE - 1 },
    ];
    const occupied = (p) => walls.some((w) => (0, constants_1.isSamePos)(w, p)) ||
        coins.some((c) => (0, constants_1.isSamePos)(c, p)) ||
        hazards.some((h) => (0, constants_1.isSamePos)(h.pos, p)) ||
        robotStarts.some((rs) => (0, constants_1.isSamePos)(rs, p));
    if (isTest) {
        // --- HIGH-ISOLATION DETERMINISTIC TEST BOARD ---
        // Each test case gets its own dedicated row to prevent cross-interference.
        // ROW 1: Conveyor Chain (South Chain)
        // (0,1)S -> (0,2)S -> (0,3)E -> (1,3)S -> (1,4)
        hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 1 }, dir: types_1.Direction.SOUTH });
        hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 2 }, dir: types_1.Direction.SOUTH });
        hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 3 }, dir: types_1.Direction.EAST });
        hazards.push({ type: "CONVEYOR", pos: { x: 1, y: 3 }, dir: types_1.Direction.SOUTH });
        // ROW 2: Oil Slick
        hazards.push({ type: "SLICK", pos: { x: 2, y: 2 } });
        // ROW 3: Warp Nodes (Isolated at x=10)
        hazards.push({ type: "WARP", pos: { x: 10, y: 3 }, targetPos: { x: 10, y: 7 } });
        hazards.push({ type: "WARP", pos: { x: 10, y: 7 }, targetPos: { x: 10, y: 3 } });
        // ROW 4: System Shock
        hazards.push({ type: "SHOCK", pos: { x: 4, y: 4 } });
        // ROW 5: Rotators (Isolated at y=5)
        hazards.push({ type: "ROTATOR", pos: { x: 6, y: 5 }, clockwise: true });
        hazards.push({ type: "ROTATOR", pos: { x: 7, y: 5 }, clockwise: false });
        // ROW 9: Magnets (Isolated at y=9)
        hazards.push({ type: "MAGNET", pos: { x: 5, y: 8 } });
        // ROW 8: Express -> Standard Chain (Velocity test)
        // EXPRESS (0,8)E -> (2,8) -> STANDARD (2,8)E -> (3,8)
        hazards.push({ type: "EXPRESS_CONVEYOR", pos: { x: 0, y: 8 }, dir: types_1.Direction.EAST });
        hazards.push({ type: "CONVEYOR", pos: { x: 2, y: 8 }, dir: types_1.Direction.EAST });
        // ROW 9: Scrambler
        hazards.push({ type: "SCRAMBLER", pos: { x: 1, y: 9 } });
        // Static Elements
        walls.push({ x: 11, y: 11 }); // One far-away wall
        hazards.push({ type: "COIN_SPAWNER", pos: { x: 0, y: 11 }, interval: 5 });
        return {
            walls,
            coins: [{ x: 5, y: 0 }, { x: 6, y: 0 }],
            hazards
        };
    }
    // --- STANDARD RANDOM BOARD LOGIC ---
    // 1. Walls
    for (let i = 0; i < constants_1.GRID_SIZE * constants_1.GRID_SIZE * 0.05; i++) {
        const pos = { x: Math.floor(Math.random() * constants_1.GRID_SIZE), y: Math.floor(Math.random() * constants_1.GRID_SIZE) };
        if (!occupied(pos))
            walls.push(pos);
    }
    // 2. Initial Coins
    while (coins.length < 12) {
        const pos = { x: Math.floor(Math.random() * constants_1.GRID_SIZE), y: Math.floor(Math.random() * constants_1.GRID_SIZE) };
        if (!occupied(pos))
            coins.push(pos);
    }
    // 3. Hand-placed Hazards
    const addHazards = (type, count, extraPropsFactory) => {
        let added = 0;
        let attempts = 0;
        while (added < count && attempts < 200) {
            const pos = { x: Math.floor(Math.random() * constants_1.GRID_SIZE), y: Math.floor(Math.random() * constants_1.GRID_SIZE) };
            if (!occupied(pos)) {
                hazards.push({ type, pos, ...extraPropsFactory() });
                added++;
            }
            attempts++;
        }
    };
    addHazards("COIN_SPAWNER", 12, () => {
        const interval = Math.random() > 0.5 ? 5 : 7;
        return {
            interval: interval,
            spawnOffset: Math.floor(Math.random() * interval)
        };
    });
    addHazards("EXPRESS_CONVEYOR", 8, () => ({ dir: Math.floor(Math.random() * 4) }));
    addHazards("CONVEYOR", 10, () => ({ dir: Math.floor(Math.random() * 4) }));
    addHazards("ROTATOR", 8, () => ({ clockwise: Math.random() > 0.5 }));
    addHazards("INSTANT_ROTATOR_CW", 4, () => ({}));
    addHazards("INSTANT_ROTATOR_CCW", 4, () => ({}));
    addHazards("PUSHER", 6, () => ({ dir: Math.floor(Math.random() * 4) }));
    addHazards("SLICK", 8, () => ({}));
    addHazards("SHOCK", 6, () => ({}));
    addHazards("SCRAMBLER", 6, () => ({}));
    const isTooCloseToAnotherMagnet = (pos) => {
        return hazards.some(h => h.type === "MAGNET" &&
            Math.abs(h.pos.x - pos.x) <= 3 &&
            Math.abs(h.pos.y - pos.y) <= 3);
    };
    let magnetsAdded = 0;
    let magnetAttempts = 0;
    while (magnetsAdded < 4 && magnetAttempts < 200) {
        const pos = { x: Math.floor(Math.random() * constants_1.GRID_SIZE), y: Math.floor(Math.random() * constants_1.GRID_SIZE) };
        if (!occupied(pos) && !isTooCloseToAnotherMagnet(pos)) {
            hazards.push({ type: "MAGNET", pos });
            magnetsAdded++;
        }
        magnetAttempts++;
    }
    // Warps
    // We want between 2 and 3 pairs of warps (4 to 6 total nodes).
    const warpPairs = Math.floor(Math.random() * 2) + 2; // Random int: 2 or 3
    let warpsAdded = 0;
    let warpAttempts = 0;
    while (warpsAdded < warpPairs && warpAttempts < 200) {
        const p1 = { x: Math.floor(Math.random() * constants_1.GRID_SIZE), y: Math.floor(Math.random() * constants_1.GRID_SIZE) };
        const p2 = { x: Math.floor(Math.random() * constants_1.GRID_SIZE), y: Math.floor(Math.random() * constants_1.GRID_SIZE) };
        // Ensure distinct positions and not occupied
        if (!(0, constants_1.isSamePos)(p1, p2) && !occupied(p1) && !occupied(p2)) {
            hazards.push({ type: "WARP", pos: p1, targetPos: p2 });
            hazards.push({ type: "WARP", pos: p2, targetPos: p1 });
            warpsAdded++;
        }
        warpAttempts++;
    }
    // 4. Fill remaining empty spots with random hazards
    for (let x = 0; x < constants_1.GRID_SIZE; x++) {
        for (let y = 0; y < constants_1.GRID_SIZE; y++) {
            const pos = { x, y };
            if (!occupied(pos)) {
                const rand = Math.random();
                if (rand < 0.2)
                    hazards.push({ type: "CONVEYOR", pos, dir: Math.floor(Math.random() * 4) });
                else if (rand < 0.3)
                    hazards.push({ type: "ROTATOR", pos, clockwise: Math.random() > 0.5 });
                else if (rand < 0.35)
                    hazards.push({ type: "SLICK", pos });
                else if (rand < 0.4)
                    hazards.push({ type: "SHOCK", pos });
            }
        }
    }
    // --- BOARD VALIDATION ---
    const isTrapped = (p) => {
        let blockedCount = 0;
        for (const dir of constants_1.DIRECTIONS) {
            const neighbor = { x: p.x + dir.dx, y: p.y + dir.dy };
            // 1. Out of Bounds
            if (neighbor.x < 0 || neighbor.x >= constants_1.GRID_SIZE || neighbor.y < 0 || neighbor.y >= constants_1.GRID_SIZE) {
                blockedCount++;
                continue;
            }
            // 2. Walls
            if (walls.some(w => (0, constants_1.isSamePos)(w, neighbor))) {
                blockedCount++;
                continue;
            }
            // 3. Hostile Conveyors (pointing AT us)
            const neighborHazard = hazards.find(h => (0, constants_1.isSamePos)(h.pos, neighbor));
            if (neighborHazard && (neighborHazard.type === "CONVEYOR" || neighborHazard.type === "EXPRESS_CONVEYOR")) {
                // If neighbor is North (dy=-1), it points South (dy=1) to be hostile.
                // dir.dx/dy is the move TO the neighbor.
                // neighborHazard.dir is the move FROM the neighbor.
                // They are hostile if they are OPPOSITE.
                // e.g. Moving NORTH (0) to neighbor. Neighbor points SOUTH (2).
                // 0 and 2 are opposite. 1 and 3 are opposite.
                // Math.abs(dir - neighborDir) == 2? No, we need index.
                // Let's rely on dx/dy check.
                const hazardDir = constants_1.DIRECTIONS[neighborHazard.dir];
                // If hazard pushes opposite to our move, it pushes back to us.
                if (hazardDir.dx === -dir.dx && hazardDir.dy === -dir.dy) {
                    blockedCount++;
                    continue;
                }
            }
        }
        return blockedCount === 4;
    };
    const hasConveyorLoop = (p) => {
        const hazard = hazards.find(h => (0, constants_1.isSamePos)(h.pos, p));
        if (!hazard || (hazard.type !== "CONVEYOR" && hazard.type !== "EXPRESS_CONVEYOR"))
            return false;
        const dir = constants_1.DIRECTIONS[hazard.dir];
        const neighbor = { x: p.x + dir.dx, y: p.y + dir.dy };
        const neighborHazard = hazards.find(h => (0, constants_1.isSamePos)(h.pos, neighbor));
        if (neighborHazard && (neighborHazard.type === "CONVEYOR" || neighborHazard.type === "EXPRESS_CONVEYOR")) {
            const neighborDir = constants_1.DIRECTIONS[neighborHazard.dir];
            if (neighborDir.dx === -dir.dx && neighborDir.dy === -dir.dy) {
                return true;
            }
        }
        return false;
    };
    // Helper to remove obstacle at pos
    const clearTile = (p) => {
        const wIdx = walls.findIndex(w => (0, constants_1.isSamePos)(w, p));
        if (wIdx !== -1)
            walls.splice(wIdx, 1);
        const hIdx = hazards.findIndex(h => (0, constants_1.isSamePos)(h.pos, p));
        if (hIdx !== -1)
            hazards.splice(hIdx, 1);
    };
    for (let x = 0; x < constants_1.GRID_SIZE; x++) {
        for (let y = 0; y < constants_1.GRID_SIZE; y++) {
            const p = { x, y };
            // Skip if this tile itself is a wall
            if (walls.some(w => (0, constants_1.isSamePos)(w, p)))
                continue;
            // 1. Fix Conveyor Loops
            if (hasConveyorLoop(p)) {
                // Break the loop by removing the conveyor at current position
                clearTile(p);
            }
            // 2. Fix Trapped Tiles
            if (isTrapped(p)) {
                // Find a valid neighbor to open up
                for (const dir of constants_1.DIRECTIONS) {
                    const neighbor = { x: p.x + dir.dx, y: p.y + dir.dy };
                    // Check strictly for bounds.
                    if (neighbor.x >= 0 && neighbor.x < constants_1.GRID_SIZE && neighbor.y >= 0 && neighbor.y < constants_1.GRID_SIZE) {
                        // We found a neighbor in bounds that is blocking us (otherwise isTrapped wouldn't be true).
                        // Clear it to make an exit.
                        clearTile(neighbor);
                        break; // One exit is enough
                    }
                }
            }
        }
    }
    return { walls, coins, hazards };
};
exports.generateBoardElements = generateBoardElements;
