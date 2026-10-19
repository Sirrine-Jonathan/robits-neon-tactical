"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateBoardElements = exports.getBotStartPositions = exports.getFacingTowardCenter = exports.getArenaStartPositions = void 0;
// src/game/boardGenerator.ts
const types_1 = require("../types");
const utils_1 = require("./utils");
const getArenaStartPositions = (gridSize, playerCount = 10) => {
    const perimeter = [];
    for (let x = 0; x < gridSize; x++)
        perimeter.push({ x, y: 0 });
    for (let y = 1; y < gridSize; y++)
        perimeter.push({ x: gridSize - 1, y });
    for (let x = gridSize - 2; x >= 0; x--)
        perimeter.push({ x, y: gridSize - 1 });
    for (let y = gridSize - 2; y > 0; y--)
        perimeter.push({ x: 0, y });
    const count = Math.min(Math.max(0, playerCount), perimeter.length);
    return Array.from({ length: count }, (_, index) => perimeter[Math.floor((index * perimeter.length) / count)]);
};
exports.getArenaStartPositions = getArenaStartPositions;
const getFacingTowardCenter = (position, gridSize) => {
    const dx = (gridSize - 1) / 2 - position.x;
    const dy = (gridSize - 1) / 2 - position.y;
    if (Math.abs(dx) > Math.abs(dy)) {
        return dx > 0 ? types_1.Direction.EAST : types_1.Direction.WEST;
    }
    return dy > 0 ? types_1.Direction.SOUTH : types_1.Direction.NORTH;
};
exports.getFacingTowardCenter = getFacingTowardCenter;
const getBotStartPositions = (gridSize) => (0, exports.getArenaStartPositions)(gridSize).slice(1);
exports.getBotStartPositions = getBotStartPositions;
const generateBoardElements = (isTest = false, gridSize = 12, enabledHazards) => {
    const walls = [];
    const coins = [];
    const hazards = [];
    const isHazardEnabled = (type) => {
        if (!enabledHazards)
            return true;
        // Handle special cases where multiple internal types map to one UI toggle
        if (type === "ROTATOR_CW" || type === "ROTATOR_CCW")
            return enabledHazards.includes("ROTATOR");
        if (type === "INSTANT_ROTATOR_CW" || type === "INSTANT_ROTATOR_CCW")
            return enabledHazards.includes("INSTANT_ROTATOR");
        return enabledHazards.includes(type);
    };
    const robotStarts = [
        (0, exports.getArenaStartPositions)(gridSize)[0],
        ...(0, exports.getBotStartPositions)(gridSize)
    ];
    const occupied = (p) => walls.some((w) => (0, utils_1.isSamePos)(w, p)) ||
        coins.some((c) => (0, utils_1.isSamePos)(c, p)) ||
        hazards.some((h) => (0, utils_1.isSamePos)(h.pos, p)) ||
        robotStarts.some((rs) => (0, utils_1.isSamePos)(rs, p));
    if (isTest) {
        // --- HIGH-ISOLATION DETERMINISTIC TEST BOARD ---
        if (gridSize >= 12) {
            // ROW 1: Conveyor Chain (South Chain)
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
            // ROW 8: Standard Conveyor Chain
            hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 8 }, dir: types_1.Direction.EAST });
            hazards.push({ type: "CONVEYOR", pos: { x: 1, y: 8 }, dir: types_1.Direction.EAST });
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
        else {
            // Smaller test board (e.g. for full game E2E)
            return {
                walls: [],
                coins: [{ x: 1, y: 1 }, { x: Math.min(2, gridSize - 1), y: Math.min(2, gridSize - 1) }],
                hazards: []
            };
        }
    }
    // --- STANDARD RANDOM BOARD LOGIC ---
    const totalTiles = gridSize * gridSize;
    const reservedTiles = robotStarts.length;
    const availableForObjects = totalTiles - reservedTiles;
    // 1. Walls (Max 10% of available space)
    const maxWalls = Math.floor(availableForObjects * 0.1);
    for (let i = 0; i < maxWalls; i++) {
        const pos = { x: Math.floor(Math.random() * gridSize), y: Math.floor(Math.random() * gridSize) };
        if (!occupied(pos))
            walls.push(pos);
    }
    // 2. Initial Coins (Max 20% of available space or 12)
    const targetCoins = Math.min(12, Math.floor(availableForObjects * 0.2));
    let coinAttempts = 0;
    while (coins.length < targetCoins && coinAttempts < 100) {
        const pos = { x: Math.floor(Math.random() * gridSize), y: Math.floor(Math.random() * gridSize) };
        if (!occupied(pos))
            coins.push(pos);
        coinAttempts++;
    }
    // 3. Hand-placed Hazards
    const addHazards = (type, count, extraPropsFactory) => {
        if (!isHazardEnabled(type))
            return;
        let added = 0;
        let attempts = 0;
        while (added < count && attempts < 200) {
            const pos = { x: Math.floor(Math.random() * gridSize), y: Math.floor(Math.random() * gridSize) };
            if (!occupied(pos)) {
                hazards.push({ type, pos, ...extraPropsFactory() });
                added++;
            }
            attempts++;
        }
    };
    const hazardCountMultiplier = gridSize / 12;
    addHazards("COIN_SPAWNER", Math.floor(12 * hazardCountMultiplier), () => {
        const interval = Math.random() > 0.5 ? 5 : 7;
        return {
            interval: interval,
            spawnOffset: Math.floor(Math.random() * interval)
        };
    });
    addHazards("CONVEYOR", Math.floor(10 * hazardCountMultiplier), () => ({ dir: Math.floor(Math.random() * 4) }));
    addHazards("ROTATOR", Math.floor(8 * hazardCountMultiplier), () => ({ clockwise: Math.random() > 0.5 }));
    addHazards("INSTANT_ROTATOR_CW", Math.floor(4 * hazardCountMultiplier), () => ({}));
    addHazards("INSTANT_ROTATOR_CCW", Math.floor(4 * hazardCountMultiplier), () => ({}));
    addHazards("PUSHER", Math.floor(6 * hazardCountMultiplier), () => ({ dir: Math.floor(Math.random() * 4) }));
    addHazards("SLICK", Math.floor(8 * hazardCountMultiplier), () => ({}));
    addHazards("SHOCK", Math.floor(6 * hazardCountMultiplier), () => ({}));
    addHazards("SCRAMBLER", Math.floor(6 * hazardCountMultiplier), () => ({}));
    const isTooCloseToAnotherMagnet = (pos) => {
        return hazards.some(h => h.type === "MAGNET" &&
            Math.abs(h.pos.x - pos.x) <= 3 &&
            Math.abs(h.pos.y - pos.y) <= 3);
    };
    if (isHazardEnabled("MAGNET")) {
        let magnetsAdded = 0;
        let magnetAttempts = 0;
        const targetMagnets = Math.floor(4 * hazardCountMultiplier);
        while (magnetsAdded < targetMagnets && magnetAttempts < 200) {
            const pos = { x: Math.floor(Math.random() * gridSize), y: Math.floor(Math.random() * gridSize) };
            if (!occupied(pos) && !isTooCloseToAnotherMagnet(pos)) {
                hazards.push({ type: "MAGNET", pos });
                magnetsAdded++;
            }
            magnetAttempts++;
        }
    }
    // Warps
    if (isHazardEnabled("WARP")) {
        const warpPairs = Math.max(1, Math.floor(Math.random() * 2) + Math.floor(1 * hazardCountMultiplier));
        let warpsAdded = 0;
        let warpAttempts = 0;
        while (warpsAdded < warpPairs && warpAttempts < 200) {
            const p1 = { x: Math.floor(Math.random() * gridSize), y: Math.floor(Math.random() * gridSize) };
            const p2 = { x: Math.floor(Math.random() * gridSize), y: Math.floor(Math.random() * gridSize) };
            // Ensure distinct positions and not occupied
            if (!(0, utils_1.isSamePos)(p1, p2) && !occupied(p1) && !occupied(p2)) {
                hazards.push({ type: "WARP", pos: p1, targetPos: p2 });
                hazards.push({ type: "WARP", pos: p2, targetPos: p1 });
                warpsAdded++;
            }
            warpAttempts++;
        }
    }
    // 4. Fill remaining empty spots with random hazards
    for (let x = 0; x < gridSize; x++) {
        for (let y = 0; y < gridSize; y++) {
            const pos = { x, y };
            if (!occupied(pos)) {
                const rand = Math.random();
                if (rand < 0.2 && isHazardEnabled("CONVEYOR"))
                    hazards.push({ type: "CONVEYOR", pos, dir: Math.floor(Math.random() * 4) });
                else if (rand < 0.3 && isHazardEnabled("ROTATOR"))
                    hazards.push({ type: "ROTATOR", pos, clockwise: Math.random() > 0.5 });
                else if (rand < 0.35 && isHazardEnabled("SLICK"))
                    hazards.push({ type: "SLICK", pos });
                else if (rand < 0.4 && isHazardEnabled("SHOCK"))
                    hazards.push({ type: "SHOCK", pos });
            }
        }
    }
    // --- BOARD VALIDATION ---
    const isTrapped = (p) => {
        let blockedCount = 0;
        for (const dir of utils_1.DIRECTIONS) {
            const neighbor = { x: p.x + dir.dx, y: p.y + dir.dy };
            // 1. Out of Bounds
            if (neighbor.x < 0 || neighbor.x >= gridSize || neighbor.y < 0 || neighbor.y >= gridSize) {
                blockedCount++;
                continue;
            }
            // 2. Walls
            if (walls.some(w => (0, utils_1.isSamePos)(w, neighbor))) {
                blockedCount++;
                continue;
            }
            // 3. Hostile Conveyors (pointing AT us)
            const neighborHazard = hazards.find(h => (0, utils_1.isSamePos)(h.pos, neighbor));
            if (neighborHazard?.type === "CONVEYOR") {
                const hazardDir = utils_1.DIRECTIONS[neighborHazard.dir];
                if (hazardDir.dx === -dir.dx && hazardDir.dy === -dir.dy) {
                    blockedCount++;
                    continue;
                }
            }
        }
        return blockedCount === 4;
    };
    const hasConveyorLoop = (p) => {
        const hazard = hazards.find(h => (0, utils_1.isSamePos)(h.pos, p));
        if (!hazard || hazard.type !== "CONVEYOR")
            return false;
        const dir = utils_1.DIRECTIONS[hazard.dir];
        const neighbor = { x: p.x + dir.dx, y: p.y + dir.dy };
        const neighborHazard = hazards.find(h => (0, utils_1.isSamePos)(h.pos, neighbor));
        if (neighborHazard?.type === "CONVEYOR") {
            const neighborDir = utils_1.DIRECTIONS[neighborHazard.dir];
            if (neighborDir.dx === -dir.dx && neighborDir.dy === -dir.dy) {
                return true;
            }
        }
        return false;
    };
    const clearTile = (p) => {
        const wIdx = walls.findIndex(w => (0, utils_1.isSamePos)(w, p));
        if (wIdx !== -1)
            walls.splice(wIdx, 1);
        const hIdx = hazards.findIndex(h => (0, utils_1.isSamePos)(h.pos, p));
        if (hIdx !== -1)
            hazards.splice(hIdx, 1);
    };
    for (let x = 0; x < gridSize; x++) {
        for (let y = 0; y < gridSize; y++) {
            const p = { x, y };
            if (walls.some(w => (0, utils_1.isSamePos)(w, p)))
                continue;
            if (hasConveyorLoop(p))
                clearTile(p);
            if (isTrapped(p)) {
                for (const dir of utils_1.DIRECTIONS) {
                    const neighbor = { x: p.x + dir.dx, y: p.y + dir.dy };
                    if (neighbor.x >= 0 && neighbor.x < gridSize && neighbor.y >= 0 && neighbor.y < gridSize) {
                        clearTile(neighbor);
                        break;
                    }
                }
            }
        }
    }
    return { walls, coins, hazards };
};
exports.generateBoardElements = generateBoardElements;
