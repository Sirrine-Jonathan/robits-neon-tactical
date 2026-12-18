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
const HAZARD_COVERAGE = 0.4;
const generateBoardElements = (isTest = false, gridSize = 12, enabledHazards) => {
    const walls = [];
    const coins = [];
    const hazards = [];
    const isHazardEnabled = (type) => {
        if (type === "COIN_SPAWNER")
            return true;
        if (!enabledHazards)
            return true;
        // Handle special cases where multiple internal types map to one UI toggle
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
            // ROW 5: Instant rotators (Isolated at y=5)
            hazards.push({ type: "INSTANT_ROTATOR_CW", pos: { x: 6, y: 5 } });
            hazards.push({ type: "INSTANT_ROTATOR_CCW", pos: { x: 7, y: 5 } });
            // ROW 9: Magnets (Isolated at y=9)
            hazards.push({ type: "MAGNET", pos: { x: 5, y: 8 } });
            // ROW 8: Standard Conveyor Chain
            hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 8 }, dir: types_1.Direction.EAST });
            hazards.push({ type: "CONVEYOR", pos: { x: 1, y: 8 }, dir: types_1.Direction.EAST });
            // Static Elements
            walls.push({ x: 11, y: 11 }); // One far-away wall
            hazards.push({ type: "COIN_SPAWNER", pos: { x: 0, y: 11 }, interval: 5 });
            // All coins come from spawners; these two start spawned.
            hazards.push({ type: "COIN_SPAWNER", pos: { x: 5, y: 0 }, interval: 5 });
            hazards.push({ type: "COIN_SPAWNER", pos: { x: 6, y: 0 }, interval: 5 });
            return {
                walls,
                coins: [{ x: 5, y: 0 }, { x: 6, y: 0 }],
                hazards
            };
        }
        else {
            // Smaller test board (e.g. for full game E2E)
            const coinSpots = [
                { x: 1, y: 1 },
                { x: Math.min(2, gridSize - 1), y: Math.min(2, gridSize - 1) },
            ];
            return {
                walls: [],
                coins: coinSpots,
                // All coins come from spawners; both start spawned
                // and effectively never respawn during a test game.
                hazards: coinSpots.map((pos) => ({
                    type: "COIN_SPAWNER",
                    pos,
                    interval: 99,
                    nextSpawnTurn: 99,
                })),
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
    // 2. Coins: all coins come from coin spawners (placed with
    // the hazards below); some spawners start with a coin already
    // spawned, the rest count down. No scattered coins.
    // 3. Distribute a fixed share of the map evenly across enabled hazard types.
    const hazardFactories = {
        COIN_SPAWNER: (pos) => {
            const interval = 3 + Math.floor(Math.random() * 5); // reload 3-7 turns
            return { type: "COIN_SPAWNER", pos, interval, spawnOffset: Math.floor(Math.random() * interval) };
        },
        CONVEYOR: (pos) => ({ type: "CONVEYOR", pos, dir: Math.floor(Math.random() * 4) }),
        INSTANT_ROTATOR: (pos) => ({
            type: Math.random() > 0.5 ? "INSTANT_ROTATOR_CW" : "INSTANT_ROTATOR_CCW",
            pos,
        }),
        SLICK: (pos) => ({ type: "SLICK", pos }),
        SHOCK: (pos) => ({ type: "SHOCK", pos }),
        MAGNET: (pos) => ({ type: "MAGNET", pos }),
        WARP: (pos) => ({ type: "WARP", pos }),
    };
    const hazardTypes = Object.keys(hazardFactories).filter(isHazardEnabled);
    // Keep the old hazard density: the tiles scattered coins used
    // to occupy stay out of the hazard budget even though coins
    // now live on spawners.
    const formerCoinTiles = Math.min(12, Math.floor(availableForObjects * 0.2));
    const availableHazardTiles = totalTiles - robotStarts.length - walls.length - formerCoinTiles;
    const hazardBudget = Math.floor(availableHazardTiles * HAZARD_COVERAGE);
    // Spawners carry the whole coin economy, so they get double
    // density; conveyors get a modest boost so chains can be long.
    const hazardWeights = { COIN_SPAWNER: 2, CONVEYOR: 1.25 };
    const totalWeight = hazardTypes.reduce((sum, t) => sum + (hazardWeights[t] ?? 1), 0);
    const exactCounts = hazardTypes.map((t) => (hazardBudget * (hazardWeights[t] ?? 1)) / totalWeight);
    const hazardCounts = exactCounts.map((c) => Math.floor(c));
    let unassigned = hazardBudget - hazardCounts.reduce((a, b) => a + b, 0);
    const byRemainder = exactCounts
        .map((c, i) => ({ i, remainder: c - Math.floor(c) }))
        .sort((a, b) => b.remainder - a.remainder);
    for (let k = 0; unassigned > 0 && byRemainder.length > 0; k++, unassigned--) {
        hazardCounts[byRemainder[k % byRemainder.length].i]++;
    }
    const openTiles = [];
    for (let x = 0; x < gridSize; x++) {
        for (let y = 0; y < gridSize; y++) {
            const pos = { x, y };
            if (!occupied(pos))
                openTiles.push(pos);
        }
    }
    for (let i = openTiles.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [openTiles[i], openTiles[j]] = [openTiles[j], openTiles[i]];
    }
    let nextTile = 0;
    hazardTypes.forEach((type, typeIndex) => {
        const requestedCount = hazardCounts[typeIndex];
        if (type === "WARP") {
            const warpCount = requestedCount - (requestedCount % 2);
            for (let i = 0; i < warpCount && nextTile + 1 < openTiles.length; i += 2) {
                const firstPos = openTiles[nextTile++];
                const secondPos = openTiles[nextTile++];
                hazards.push({ type: "WARP", pos: firstPos, targetPos: secondPos }, { type: "WARP", pos: secondPos, targetPos: firstPos });
            }
            return;
        }
        if (type === "CONVEYOR") {
            // Conveyors come in larger chains of 5-8 belts that
            // often turn: each tile points at the next tile in the
            // chain, so a turn is a tile pointing perpendicular to
            // the tile before it. Two belts never point directly
            // at one another (head-on), within a chain or against
            // belts already placed.
            const chainLengths = [];
            let remaining = requestedCount;
            while (remaining > 0) {
                if (remaining <= 8) {
                    chainLengths.push(remaining);
                    remaining = 0;
                }
                else {
                    const len = 5 + Math.floor(Math.random() * 3); // 5-7
                    chainLengths.push(len);
                    remaining -= len;
                }
            }
            const inBounds = (t) => t.x >= 0 && t.x < gridSize && t.y >= 0 && t.y < gridSize;
            const pointsAt = (from, dir, to) => {
                const d = utils_1.DIRECTIONS[dir];
                return from.x + d.dx === to.x && from.y + d.dy === to.y;
            };
            const createsCycle = (tiles) => {
                const all = new Map();
                for (const h of hazards) {
                    if (h.type === "CONVEYOR" && h.dir !== undefined) {
                        all.set(`${h.pos.x},${h.pos.y}`, { pos: h.pos, dir: h.dir });
                    }
                }
                for (const t of tiles)
                    all.set(`${t.pos.x},${t.pos.y}`, t);
                // A chain whose last belt points back into its own
                // path (or into an earlier chain that leads back)
                // forms a cycle that would trap a robot orbiting
                // it. Following belts from any new tile must
                // terminate off the belts.
                return tiles.some((start) => {
                    const seen = new Set();
                    let current = start;
                    while (current) {
                        const key = `${current.pos.x},${current.pos.y}`;
                        if (seen.has(key))
                            return true;
                        seen.add(key);
                        const d = utils_1.DIRECTIONS[current.dir];
                        current = all.get(`${current.pos.x + d.dx},${current.pos.y + d.dy}`);
                    }
                    return false;
                });
            };
            const headOn = (tiles) => {
                const all = [
                    ...hazards.filter((h) => h.type === "CONVEYOR" && h.dir !== undefined)
                        .map((h) => ({ pos: h.pos, dir: h.dir })),
                    ...tiles,
                ];
                return tiles.some((a) => all.some((b) => a !== b &&
                    pointsAt(a.pos, a.dir, b.pos) &&
                    pointsAt(b.pos, b.dir, a.pos)));
            };
            for (const len of chainLengths) {
                let placed = false;
                for (let attempt = 0; attempt < 600 && !placed; attempt++) {
                    let dir = Math.floor(Math.random() * 4);
                    const startPos = {
                        x: Math.floor(Math.random() * gridSize),
                        y: Math.floor(Math.random() * gridSize),
                    };
                    const path = [startPos];
                    const dirs = [];
                    let turns = 0;
                    // Force at least one turn in longer chains, and
                    // turn often (45%) at other steps.
                    const forcedTurnStep = len >= 5 ? 1 + Math.floor(Math.random() * (len - 2)) : -1;
                    let ok = inBounds(startPos);
                    for (let step = 0; ok && step < len - 1; step++) {
                        if (step === forcedTurnStep || Math.random() < 0.45) {
                            dir = ((dir + (Math.random() < 0.5 ? 1 : 3)) % 4);
                            turns++;
                        }
                        const d = utils_1.DIRECTIONS[dir];
                        const next = { x: path[step].x + d.dx, y: path[step].y + d.dy };
                        if (!inBounds(next) || path.some((p) => (0, utils_1.isSamePos)(p, next))) {
                            ok = false;
                            break;
                        }
                        dirs.push(dir);
                        path.push(next);
                    }
                    if (!ok || path.length !== len)
                        continue;
                    if (len >= 5 && turns === 0)
                        continue;
                    // Last tile keeps travelling (or turns) off the
                    // chain onto a safe exit tile.
                    if (Math.random() < 0.35) {
                        dir = ((dir + (Math.random() < 0.5 ? 1 : 3)) % 4);
                    }
                    dirs.push(dir);
                    const d = utils_1.DIRECTIONS[dir];
                    const exit = { x: path[len - 1].x + d.dx, y: path[len - 1].y + d.dy };
                    if (!inBounds(exit))
                        continue;
                    if (walls.some((w) => (0, utils_1.isSamePos)(w, exit)))
                        continue;
                    if (robotStarts.some((rs) => (0, utils_1.isSamePos)(rs, exit)))
                        continue;
                    const indexes = path.map((tile) => openTiles.findIndex((t, idx) => idx >= nextTile && (0, utils_1.isSamePos)(t, tile)));
                    if (indexes.some((idx) => idx === -1))
                        continue;
                    const tiles = path.map((pos, i) => ({ pos, dir: dirs[i] }));
                    if (headOn(tiles) || createsCycle(tiles))
                        continue;
                    indexes.sort((a, b) => b - a).forEach((idx) => openTiles.splice(idx, 1));
                    tiles.forEach(({ pos, dir: tileDir }) => hazards.push({ type: "CONVEYOR", pos, dir: tileDir }));
                    placed = true;
                }
                if (!placed) {
                    // Cramped board fallback: single belts whose
                    // direction never points head-on at a neighbour.
                    let fallbackPlaced = 0;
                    let fallbackAttempts = 0;
                    while (fallbackPlaced < len &&
                        nextTile < openTiles.length &&
                        fallbackAttempts < openTiles.length - nextTile + len) {
                        fallbackAttempts++;
                        const pos = openTiles[nextTile];
                        const safeDirs = [0, 1, 2, 3].filter((candidate) => {
                            const d = utils_1.DIRECTIONS[candidate];
                            const exit = { x: pos.x + d.dx, y: pos.y + d.dy };
                            return (inBounds(exit) &&
                                !walls.some((w) => (0, utils_1.isSamePos)(w, exit)) &&
                                !robotStarts.some((rs) => (0, utils_1.isSamePos)(rs, exit)) &&
                                !headOn([{ pos, dir: candidate }]) &&
                                !createsCycle([{ pos, dir: candidate }]));
                        });
                        // No safe direction: skip the belt rather
                        // than place one that traps a robot, and
                        // rotate the tile to the back of the pool
                        // so later hazard types can still use it.
                        if (!safeDirs.length) {
                            openTiles.push(openTiles.splice(nextTile, 1)[0]);
                            continue;
                        }
                        nextTile++;
                        fallbackPlaced++;
                        const dir = safeDirs[Math.floor(Math.random() * safeDirs.length)];
                        hazards.push({ type: "CONVEYOR", pos, dir });
                    }
                }
            }
            return;
        }
        for (let i = 0; i < requestedCount && nextTile < openTiles.length; i++) {
            hazards.push(hazardFactories[type](openTiles[nextTile++]));
        }
    });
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
    // --- CONNECTIVITY REPAIR ---
    // Random walls can enclose a start or a coin spawner in a
    // pocket no robot can enter. Every start and spawner must be
    // reachable from the first start through non-wall tiles
    // (hazards never block movement outright). Remove walls
    // bordering the reachable region until everything connects;
    // each removal strictly grows the reachable region.
    const reachableFromFirstStart = () => {
        const seen = new Set([`${robotStarts[0].x},${robotStarts[0].y}`]);
        const queue = [robotStarts[0]];
        while (queue.length) {
            const p = queue.pop();
            for (const d of utils_1.DIRECTIONS) {
                const n = { x: p.x + d.dx, y: p.y + d.dy };
                const key = `${n.x},${n.y}`;
                if (n.x < 0 || n.x >= gridSize || n.y < 0 || n.y >= gridSize ||
                    walls.some((w) => (0, utils_1.isSamePos)(w, n)) || seen.has(key))
                    continue;
                seen.add(key);
                queue.push(n);
            }
        }
        return seen;
    };
    for (let guard = 0; guard < walls.length + 1; guard++) {
        const seen = reachableFromFirstStart();
        const targets = [
            ...robotStarts,
            ...hazards.filter((h) => h.type === "COIN_SPAWNER").map((h) => h.pos),
        ];
        if (targets.every((t) => seen.has(`${t.x},${t.y}`)))
            break;
        const borderWall = walls.findIndex((w) => utils_1.DIRECTIONS.some((d) => seen.has(`${w.x + d.dx},${w.y + d.dy}`)));
        if (borderWall === -1)
            break;
        walls.splice(borderWall, 1);
    }
    // Seed starting coins on about half the spawners (at least
    // one spawned and, with 2+ spawners, at least one counting
    // down), shuffled so seeded spawners are not clustered by
    // placement order.
    const spawners = hazards.filter((h) => h.type === "COIN_SPAWNER");
    const shuffled = [...spawners];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const seededCount = spawners.length === 0
        ? 0
        : Math.min(spawners.length > 1 ? spawners.length - 1 : 1, Math.max(1, Math.round(spawners.length / 2)));
    shuffled.slice(0, seededCount).forEach((spawner) => {
        coins.push({ ...spawner.pos });
    });
    return { walls, coins, hazards };
};
exports.generateBoardElements = generateBoardElements;
