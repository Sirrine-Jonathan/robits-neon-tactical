// src/game/boardGenerator.ts
import { Hazard, Position, Direction } from "../types";
import { DIRECTIONS, isSamePos } from "./utils";

export const getArenaStartPositions = (
    gridSize: number,
    playerCount = 10
): Position[] => {
    const perimeter: Position[] = [];
    for (let x = 0; x < gridSize; x++) perimeter.push({ x, y: 0 });
    for (let y = 1; y < gridSize; y++) perimeter.push({ x: gridSize - 1, y });
    for (let x = gridSize - 2; x >= 0; x--) perimeter.push({ x, y: gridSize - 1 });
    for (let y = gridSize - 2; y > 0; y--) perimeter.push({ x: 0, y });

    const count = Math.min(Math.max(0, playerCount), perimeter.length);
    return Array.from(
        { length: count },
        (_, index) => perimeter[Math.floor((index * perimeter.length) / count)]
    );
};

export const getFacingTowardCenter = (
    position: Position,
    gridSize: number
): Direction => {
    const dx = (gridSize - 1) / 2 - position.x;
    const dy = (gridSize - 1) / 2 - position.y;
    if (Math.abs(dx) > Math.abs(dy)) {
        return dx > 0 ? Direction.EAST : Direction.WEST;
    }
    return dy > 0 ? Direction.SOUTH : Direction.NORTH;
};

export const getBotStartPositions = (gridSize: number): Position[] =>
    getArenaStartPositions(gridSize).slice(1);

const HAZARD_COVERAGE = 0.4;

export const generateBoardElements = (
    isTest: boolean = false, 
    gridSize: number = 12,
    enabledHazards?: string[]
): { walls: Position[]; coins: Position[]; hazards: Hazard[] } => {
    const walls: Position[] = [];
    const coins: Position[] = [];
    const hazards: Hazard[] = [];

    const isHazardEnabled = (type: string) => {
        if (type === "COIN_SPAWNER") return true;
        if (!enabledHazards) return true;
        // Handle special cases where multiple internal types map to one UI toggle
        if (type === "INSTANT_ROTATOR_CW" || type === "INSTANT_ROTATOR_CCW") return enabledHazards.includes("INSTANT_ROTATOR");
        return enabledHazards.includes(type);
    };

    const robotStarts: Position[] = [
      getArenaStartPositions(gridSize)[0],
      ...getBotStartPositions(gridSize)
    ];

    const occupied = (p: Position) =>
      walls.some((w) => isSamePos(w, p)) ||
      coins.some((c) => isSamePos(c, p)) ||
      hazards.some((h) => isSamePos(h.pos, p)) ||
      robotStarts.some((rs) => isSamePos(rs, p));

    if (isTest) {
        // --- HIGH-ISOLATION DETERMINISTIC TEST BOARD ---
        if (gridSize >= 12) {
            // ROW 1: Conveyor Chain (South Chain)
            hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 1 }, dir: Direction.SOUTH });
            hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 2 }, dir: Direction.SOUTH });
            hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 3 }, dir: Direction.EAST });
            hazards.push({ type: "CONVEYOR", pos: { x: 1, y: 3 }, dir: Direction.SOUTH });

            // ROW 2: Oil Slick
            hazards.push({ type: "SLICK", pos: { x: 2, y: 2 } });

            // ROW 3: Warp Nodes (Isolated at x=10)
            hazards.push({ type: "WARP", pos: { x: 10, y: 3 }, targetPos: { x: 10, y: 7 } });
            hazards.push({ type: "WARP", pos: { x: 10, y: 7 }, targetPos: { x: 10, y: 3 } });

            // ROW 4: Lightning
            hazards.push({ type: "SHOCK", pos: { x: 4, y: 4 } });

            // ROW 5: Instant rotators (Isolated at y=5)
            hazards.push({ type: "INSTANT_ROTATOR_CW", pos: { x: 6, y: 5 } });
            hazards.push({ type: "INSTANT_ROTATOR_CCW", pos: { x: 7, y: 5 } });

            // ROW 9: Magnets (Isolated at y=9)
            hazards.push({ type: "MAGNET", pos: { x: 5, y: 8 } });

            // ROW 8: Standard Conveyor Chain
            hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 8 }, dir: Direction.EAST });
            hazards.push({ type: "CONVEYOR", pos: { x: 1, y: 8 }, dir: Direction.EAST });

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
        } else {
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
                    type: "COIN_SPAWNER" as const,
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
      if (!occupied(pos)) walls.push(pos);
    }

    // 2. Coins: all coins come from coin spawners (placed with
    // the hazards below); some spawners start with a coin already
    // spawned, the rest count down. No scattered coins.

    // 3. Distribute a fixed share of the map evenly across enabled hazard types.
    const hazardFactories: Record<string, (pos: Position) => Hazard> = {
        COIN_SPAWNER: (pos) => {
            const interval = 3 + Math.floor(Math.random() * 5); // reload 3-7 turns
            return { type: "COIN_SPAWNER", pos, interval, spawnOffset: Math.floor(Math.random() * interval) };
        },
        CONVEYOR: (pos) => ({ type: "CONVEYOR", pos, dir: Math.floor(Math.random() * 4) as Direction }),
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
    const hazardWeights: Record<string, number> = { COIN_SPAWNER: 2, CONVEYOR: 1.25 };
    const totalWeight = hazardTypes.reduce((sum, t) => sum + (hazardWeights[t] ?? 1), 0);
    const exactCounts = hazardTypes.map(
        (t) => (hazardBudget * (hazardWeights[t] ?? 1)) / totalWeight
    );
    const hazardCounts = exactCounts.map((c) => Math.floor(c));
    let unassigned = hazardBudget - hazardCounts.reduce((a, b) => a + b, 0);
    const byRemainder = exactCounts
        .map((c, i) => ({ i, remainder: c - Math.floor(c) }))
        .sort((a, b) => b.remainder - a.remainder);
    for (let k = 0; unassigned > 0 && byRemainder.length > 0; k++, unassigned--) {
        hazardCounts[byRemainder[k % byRemainder.length].i]++;
    }

    const openTiles: Position[] = [];
    for (let x = 0; x < gridSize; x++) {
        for (let y = 0; y < gridSize; y++) {
            const pos = { x, y };
            if (!occupied(pos)) openTiles.push(pos);
        }
    }
    for (let i = openTiles.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [openTiles[i], openTiles[j]] = [openTiles[j], openTiles[i]];
    }

    let nextTile = 0;
    hazardTypes.forEach((type, typeIndex) => {
        const requestedCount = hazardCounts[typeIndex];
        if (type === "COIN_SPAWNER") return; // placed last, below
        if (type === "WARP") {
            // Warp pairs (same color/label) should be spread far
            // apart so teleporting actually crosses the board.
            // Taking consecutive shuffled tiles often landed a
            // pair near itself, so pick the first tile at random
            // from the remaining pool, then choose its partner
            // from the far end of that pool: at least three
            // quarters of the board span away when the pool
            // allows it, and always within a few tiles of the
            // farthest available partner.
            const warpCount = requestedCount - (requestedCount % 2);
            const minPairDistance = Math.ceil((gridSize - 1) * 0.75);
            for (let i = 0; i < warpCount && nextTile + 1 < openTiles.length; i += 2) {
                const remaining = openTiles.length - nextTile;
                const firstIndex =
                    nextTile + Math.floor(Math.random() * remaining);
                const firstPos = openTiles[firstIndex];
                const candidates = openTiles
                    .map((pos, index) => ({
                        pos,
                        index,
                        distance:
                            Math.abs(pos.x - firstPos.x) +
                            Math.abs(pos.y - firstPos.y),
                    }))
                    .filter(({ index }) => index >= nextTile && index !== firstIndex)
                    .sort((a, b) => b.distance - a.distance);
                if (!candidates.length) break;
                const farthest = candidates[0].distance;
                const cutoff = Math.max(minPairDistance, farthest - 3);
                const farCandidates = candidates.filter(
                    ({ distance }) => distance >= cutoff
                );
                const partner =
                    farCandidates[
                        Math.floor(Math.random() * farCandidates.length)
                    ] ?? candidates[0];
                const secondPos = partner.pos;
                // Remove both tiles from the pool (higher index
                // first so the lower index stays valid); nextTile
                // itself does not move, so later hazard types
                // still draw from the remaining pool.
                [firstIndex, partner.index]
                    .sort((a, b) => b - a)
                    .forEach((index) => openTiles.splice(index, 1));
                hazards.push(
                    { type: "WARP", pos: firstPos, targetPos: secondPos },
                    { type: "WARP", pos: secondPos, targetPos: firstPos }
                );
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
            const chainLengths: number[] = [];
            let remaining = requestedCount;
            while (remaining > 0) {
                if (remaining <= 8) {
                    chainLengths.push(remaining);
                    remaining = 0;
                } else {
                    const len = 5 + Math.floor(Math.random() * 3); // 5-7
                    chainLengths.push(len);
                    remaining -= len;
                }
            }
            const inBounds = (t: Position) =>
                t.x >= 0 && t.x < gridSize && t.y >= 0 && t.y < gridSize;
            const pointsAt = (from: Position, dir: Direction, to: Position) => {
                const d = DIRECTIONS[dir];
                return from.x + d.dx === to.x && from.y + d.dy === to.y;
            };
            const createsCycle = (tiles: { pos: Position; dir: Direction }[]) => {
                const all = new Map<string, { pos: Position; dir: Direction }>();
                for (const h of hazards) {
                    if (h.type === "CONVEYOR" && h.dir !== undefined) {
                        all.set(`${h.pos.x},${h.pos.y}`, { pos: h.pos, dir: h.dir as Direction });
                    }
                }
                for (const t of tiles) all.set(`${t.pos.x},${t.pos.y}`, t);
                // A chain whose last belt points back into its own
                // path (or into an earlier chain that leads back)
                // forms a cycle that would trap a robot orbiting
                // it. Following belts from any new tile must
                // terminate off the belts.
                return tiles.some((start) => {
                    const seen = new Set<string>();
                    let current: { pos: Position; dir: Direction } | undefined = start;
                    while (current) {
                        const key = `${current.pos.x},${current.pos.y}`;
                        if (seen.has(key)) return true;
                        seen.add(key);
                        const d = DIRECTIONS[current.dir];
                        current = all.get(`${current.pos.x + d.dx},${current.pos.y + d.dy}`);
                    }
                    return false;
                });
            };
            const headOn = (tiles: { pos: Position; dir: Direction }[]) => {
                const all = [
                    ...hazards.filter((h) => h.type === "CONVEYOR" && h.dir !== undefined)
                        .map((h) => ({ pos: h.pos, dir: h.dir as Direction })),
                    ...tiles,
                ];
                return tiles.some((a) =>
                    all.some((b) =>
                        a !== b &&
                        pointsAt(a.pos, a.dir, b.pos) &&
                        pointsAt(b.pos, b.dir, a.pos)
                    )
                );
            };
            for (const len of chainLengths) {
                let placed = false;
                for (let attempt = 0; attempt < 600 && !placed; attempt++) {
                    let dir = Math.floor(Math.random() * 4) as Direction;
                    const startPos = {
                        x: Math.floor(Math.random() * gridSize),
                        y: Math.floor(Math.random() * gridSize),
                    };
                    const path: Position[] = [startPos];
                    const dirs: Direction[] = [];
                    let turns = 0;
                    // Force at least one turn in longer chains, and
                    // turn often (45%) at other steps.
                    const forcedTurnStep = len >= 5 ? 1 + Math.floor(Math.random() * (len - 2)) : -1;
                    let ok = inBounds(startPos);
                    for (let step = 0; ok && step < len - 1; step++) {
                        if (step === forcedTurnStep || Math.random() < 0.45) {
                            dir = ((dir + (Math.random() < 0.5 ? 1 : 3)) % 4) as Direction;
                            turns++;
                        }
                        const d = DIRECTIONS[dir];
                        const next = { x: path[step].x + d.dx, y: path[step].y + d.dy };
                        if (!inBounds(next) || path.some((p) => isSamePos(p, next))) {
                            ok = false;
                            break;
                        }
                        dirs.push(dir);
                        path.push(next);
                    }
                    if (!ok || path.length !== len) continue;
                    if (len >= 5 && turns === 0) continue;
                    // Last tile keeps travelling (or turns) off the
                    // chain onto a safe exit tile.
                    if (Math.random() < 0.35) {
                        dir = ((dir + (Math.random() < 0.5 ? 1 : 3)) % 4) as Direction;
                    }
                    dirs.push(dir);
                    const d = DIRECTIONS[dir];
                    const exit = { x: path[len - 1].x + d.dx, y: path[len - 1].y + d.dy };
                    if (!inBounds(exit)) continue;
                    if (walls.some((w) => isSamePos(w, exit))) continue;
                    if (robotStarts.some((rs) => isSamePos(rs, exit))) continue;
                    const indexes = path.map((tile) =>
                        openTiles.findIndex((t, idx) => idx >= nextTile && isSamePos(t, tile))
                    );
                    if (indexes.some((idx) => idx === -1)) continue;
                    const tiles = path.map((pos, i) => ({ pos, dir: dirs[i] }));
                    if (headOn(tiles) || createsCycle(tiles)) continue;
                    indexes.sort((a, b) => b - a).forEach((idx) => openTiles.splice(idx, 1));
                    tiles.forEach(({ pos, dir: tileDir }) =>
                        hazards.push({ type: "CONVEYOR", pos, dir: tileDir })
                    );
                    placed = true;
                }
                if (!placed) {
                    // Cramped board fallback: single belts whose
                    // direction never points head-on at a neighbour.
                    let fallbackPlaced = 0;
                    let fallbackAttempts = 0;
                    while (
                        fallbackPlaced < len &&
                        nextTile < openTiles.length &&
                        fallbackAttempts < openTiles.length - nextTile + len
                    ) {
                        fallbackAttempts++;
                        const pos = openTiles[nextTile];
                        const safeDirs = ([0, 1, 2, 3] as Direction[]).filter(
                            (candidate) => {
                                const d = DIRECTIONS[candidate];
                                const exit = { x: pos.x + d.dx, y: pos.y + d.dy };
                                return (
                                    inBounds(exit) &&
                                    !walls.some((w) => isSamePos(w, exit)) &&
                                    !robotStarts.some((rs) => isSamePos(rs, exit)) &&
                                    !headOn([{ pos, dir: candidate }]) &&
                                    !createsCycle([{ pos, dir: candidate }])
                                );
                            }
                        );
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

        if (type === "MAGNET") {
            // Magnets never generate within Chebyshev distance 1
            // of each other (no orthogonal or diagonal neighbours):
            // adjacent magnets would fight over the same tiles and
            // chain-pull robots between them. Placement is maximin
            // over the remaining pool, like the spawners below, so
            // magnets spread across the board instead of clustering,
            // and skipped tiles stay in the pool for warps/spawners.
            const chebyshev = (a: Position, b: Position) =>
                Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
            const placed: Position[] = hazards
                .filter((h) => h.type === "MAGNET")
                .map((h) => h.pos);
            // Nearest-magnet distance maintained incrementally,
            // like the spawner placement below, so generation
            // stays fast on property-test board counts.
            const candidates = openTiles.slice(nextTile).map((pos) => ({
                pos,
                nearest: placed.length
                    ? Math.min(...placed.map((m) => chebyshev(pos, m)))
                    : gridSize,
            }));
            const takeFromPool = (pos: Position) => {
                const index = openTiles.indexOf(pos);
                if (index !== -1) openTiles.splice(index, 1);
            };
            for (let i = 0; i < requestedCount; i++) {
                let bestIndex = -1;
                let bestScore = -Infinity;
                candidates.forEach((candidate, index) => {
                    if (candidate.nearest <= 1) return;
                    const score = candidate.nearest + Math.random() * 0.5;
                    if (score > bestScore) {
                        bestScore = score;
                        bestIndex = index;
                    }
                });
                if (bestIndex !== -1) {
                    const [{ pos }] = candidates.splice(bestIndex, 1);
                    takeFromPool(pos);
                    hazards.push({ type: "MAGNET", pos });
                    placed.push(pos);
                    for (const candidate of candidates) {
                        candidate.nearest = Math.min(
                            candidate.nearest,
                            chebyshev(candidate.pos, pos)
                        );
                    }
                    continue;
                }
                // Repair: every remaining pool tile is next to a
                // placed magnet. Swap with a simple hazard (oil,
                // shock, rotator) whose tile keeps the spacing;
                // that hazard moves to a remaining pool tile, so
                // counts are preserved. Conveyors, warps, and
                // spawners are not swap partners: their direction,
                // pairing, and coin state would need rewriting.
                const swapPartner = hazards.find(
                    (h) =>
                        (h.type === "SLICK" ||
                            h.type === "SHOCK" ||
                            h.type === "INSTANT_ROTATOR_CW" ||
                            h.type === "INSTANT_ROTATOR_CCW") &&
                        placed.every((m) => chebyshev(h.pos, m) > 1)
                );
                if (swapPartner && candidates.length) {
                    const magnetPos = swapPartner.pos;
                    swapPartner.pos = candidates.splice(0, 1)[0].pos;
                    takeFromPool(swapPartner.pos);
                    hazards.push({ type: "MAGNET", pos: magnetPos });
                    placed.push(magnetPos);
                    for (const candidate of candidates) {
                        candidate.nearest = Math.min(
                            candidate.nearest,
                            chebyshev(candidate.pos, magnetPos)
                        );
                    }
                    continue;
                }
                // Cramped board with no compliant tile left: the
                // spacing invariant wins over the magnet count.
                break;
            }
            return;
        }

        for (let i = 0; i < requestedCount && nextTile < openTiles.length; i++) {
            hazards.push(hazardFactories[type](openTiles[nextTile++]));
        }
    });

    // Spawners are placed last, spread and fair among the tiles
    // the other hazards left, so spread spawners never fragment
    // conveyor chains. Count and reload intervals are unchanged.
    const spawnerCount = hazardCounts[hazardTypes.indexOf("COIN_SPAWNER")] ?? 0;
    if (spawnerCount > 0) {
        // Spawners carry the coin economy, so placement is
        // spread and fair rather than consecutive shuffled
        // tiles: greedy maximin distance between spawners,
        // with a fairness term that keeps every spawner at
        // least two tiles from any start when the board allows
        // (no start gets a coin on its doorstep) and prefers a
        // moderate distance to the nearest start, so each
        // region of the board has comparable coin access.
        // Count and reload intervals are unchanged.
        const dist = (a: Position, b: Position) =>
            Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        // Precompute start distance once per candidate and
        // maintain nearest-spawner distance incrementally, so
        // generation stays fast on property-test board counts.
        // Only tiles reachable from a start through non-wall
        // tiles can host a spawner: a coin sealed in a wall
        // pocket would be unreachable economy. Fall back to
        // the full pool only if reachable tiles run short.
        const wallKeys = new Set(walls.map((w) => `${w.x},${w.y}`));
        const reachable = new Set<string>();
        const queue: Position[] = robotStarts.length ? [robotStarts[0]] : [];
        while (queue.length) {
            const current = queue.pop()!;
            const key = `${current.x},${current.y}`;
            if (reachable.has(key) || wallKeys.has(key)) continue;
            reachable.add(key);
            for (const d of DIRECTIONS) {
                const next = { x: current.x + d.dx, y: current.y + d.dy };
                if (
                    next.x >= 0 && next.x < gridSize &&
                    next.y >= 0 && next.y < gridSize
                ) {
                    queue.push(next);
                }
            }
        }
        const pool = openTiles.slice(nextTile);
        const reachablePool = pool.filter((pos) =>
            reachable.has(`${pos.x},${pos.y}`)
        );
        const candidates = (
            reachablePool.length >= spawnerCount ? reachablePool : pool
        ).map((pos) => ({
            pos,
            nearestStart: Math.min(
                ...robotStarts.map((start) => dist(pos, start))
            ),
            nearestSpawner: gridSize,
        }));
        let placed = 0;
        while (placed < spawnerCount && candidates.length) {
            // Hard fairness constraints when the board allows:
            // never on a start's doorstep, never adjacent to
            // another spawner. Only relax on cramped boards.
            const anyAcceptable = candidates.some(
                (c) => c.nearestStart >= 2 && c.nearestSpawner >= 2
            );
            let bestIndex = -1;
            let bestScore = -Infinity;
            candidates.forEach((candidate, i) => {
                if (
                    anyAcceptable &&
                    (candidate.nearestStart < 2 || candidate.nearestSpawner < 2)
                ) {
                    return;
                }
                // Moderate start distance is fairest: two to
                // three tiles out, not on a doorstep and not
                // buried in the center where spawners would
                // fragment conveyor chains.
                const startScore =
                    candidate.nearestStart === 3
                        ? 6
                        : candidate.nearestStart === 2 || candidate.nearestStart === 4
                          ? 4
                          : candidate.nearestStart < 2
                            ? -8
                            : 0;
                const score =
                    candidate.nearestSpawner * 10 +
                    startScore +
                    Math.random() * 0.5;
                if (score > bestScore) {
                    bestScore = score;
                    bestIndex = i;
                }
            });
            if (bestIndex === -1) break;
            const [chosen] = candidates.splice(bestIndex, 1);
            const poolIndex = openTiles.findIndex(
                (pos, i) => i >= nextTile && isSamePos(pos, chosen.pos)
            );
            if (poolIndex !== -1) openTiles.splice(poolIndex, 1);
            hazards.push(hazardFactories.COIN_SPAWNER(chosen.pos));
            placed++;
            for (const candidate of candidates) {
                candidate.nearestSpawner = Math.min(
                    candidate.nearestSpawner,
                    dist(candidate.pos, chosen.pos)
                );
            }
        }

    }

    // --- BOARD VALIDATION ---
    const isTrapped = (p: Position) => {
      let blockedCount = 0;
      for (const dir of DIRECTIONS) {
        const neighbor = { x: p.x + dir.dx, y: p.y + dir.dy };
        
        // 1. Out of Bounds
        if (neighbor.x < 0 || neighbor.x >= gridSize || neighbor.y < 0 || neighbor.y >= gridSize) {
          blockedCount++;
          continue;
        }

        // 2. Walls
        if (walls.some(w => isSamePos(w, neighbor))) {
          blockedCount++;
          continue;
        }

        // 3. Hostile Conveyors (pointing AT us)
        const neighborHazard = hazards.find(h => isSamePos(h.pos, neighbor));
        if (neighborHazard?.type === "CONVEYOR") {
             const hazardDir = DIRECTIONS[neighborHazard.dir!];
             if (hazardDir.dx === -dir.dx && hazardDir.dy === -dir.dy) {
                 blockedCount++;
                 continue;
             }
        }
      }
      return blockedCount === 4;
    };

    const hasConveyorLoop = (p: Position) => {
      const hazard = hazards.find(h => isSamePos(h.pos, p));
      if (!hazard || hazard.type !== "CONVEYOR") return false;

      const dir = DIRECTIONS[hazard.dir!];
      const neighbor = { x: p.x + dir.dx, y: p.y + dir.dy };

      const neighborHazard = hazards.find(h => isSamePos(h.pos, neighbor));
      if (neighborHazard?.type === "CONVEYOR") {
          const neighborDir = DIRECTIONS[neighborHazard.dir!];
          if (neighborDir.dx === -dir.dx && neighborDir.dy === -dir.dy) {
              return true;
          }
      }
      return false;
    };

    const clearTile = (p: Position) => {
        const wIdx = walls.findIndex(w => isSamePos(w, p));
        if (wIdx !== -1) walls.splice(wIdx, 1);
        
        const hIdx = hazards.findIndex(h => isSamePos(h.pos, p));
        if (hIdx !== -1) hazards.splice(hIdx, 1);
    };

    for (let x = 0; x < gridSize; x++) {
        for (let y = 0; y < gridSize; y++) {
            const p = { x, y };
            if (walls.some(w => isSamePos(w, p))) continue;

            if (hasConveyorLoop(p)) clearTile(p);

            if (isTrapped(p)) {
                 for (const dir of DIRECTIONS) {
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
        const seen = new Set<string>([`${robotStarts[0].x},${robotStarts[0].y}`]);
        const queue = [robotStarts[0]];
        while (queue.length) {
            const p = queue.pop()!;
            for (const d of DIRECTIONS) {
                const n = { x: p.x + d.dx, y: p.y + d.dy };
                const key = `${n.x},${n.y}`;
                if (
                    n.x < 0 || n.x >= gridSize || n.y < 0 || n.y >= gridSize ||
                    walls.some((w) => isSamePos(w, n)) || seen.has(key)
                ) continue;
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
        if (targets.every((t) => seen.has(`${t.x},${t.y}`))) break;
        const borderWall = walls.findIndex((w) =>
            DIRECTIONS.some((d) => seen.has(`${w.x + d.dx},${w.y + d.dy}`))
        );
        if (borderWall === -1) break;
        walls.splice(borderWall, 1);
    }

    // --- MAGNET SPACING REPAIR ---
    // Placement above already spaces magnets more than one
    // Chebyshev step apart; this pass guarantees the invariant
    // on the returned board even if a future placement path
    // (or the validation clears above) changes that. A magnet
    // that ended up next to another relocates to an empty
    // compliant tile, swaps with a simple hazard if no empty
    // tile qualifies, and is dropped only when neither works.
    const chebyshev = (a: Position, b: Position) =>
        Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
    for (let guard = 0; guard < gridSize * gridSize; guard++) {
        const magnets = hazards.filter((h) => h.type === "MAGNET");
        const violating = magnets.find((magnet) =>
            magnets.some(
                (other) => other !== magnet && chebyshev(magnet.pos, other.pos) <= 1
            )
        );
        if (!violating) break;
        const others = magnets.filter((m) => m !== violating);
        const compliant = (pos: Position) =>
            others.every((m) => chebyshev(pos, m.pos) > 1);
        let relocated = false;
        for (let x = 0; x < gridSize && !relocated; x++) {
            for (let y = 0; y < gridSize && !relocated; y++) {
                const pos = { x, y };
                if (
                    compliant(pos) &&
                    !walls.some((w) => isSamePos(w, pos)) &&
                    !hazards.some((h) => isSamePos(h.pos, pos)) &&
                    !robotStarts.some((rs) => isSamePos(rs, pos))
                ) {
                    violating.pos = pos;
                    relocated = true;
                }
            }
        }
        if (relocated) continue;
        const swapPartner = hazards.find(
            (h) =>
                (h.type === "SLICK" ||
                    h.type === "SHOCK" ||
                    h.type === "INSTANT_ROTATOR_CW" ||
                    h.type === "INSTANT_ROTATOR_CCW") &&
                compliant(h.pos)
        );
        if (swapPartner) {
            const magnetPos = violating.pos;
            violating.pos = swapPartner.pos;
            swapPartner.pos = magnetPos;
            continue;
        }
        hazards.splice(hazards.indexOf(violating), 1);
    }

    // Preload most spawners with a coin (about 85-90%, and at
    // least one counting down when there are four or more) so the
    // opening turns are about routing, not waiting. Which spawners
    // start empty is spread out too, so no region starts coin-poor.
    // Schedules are staggered across each spawner's reload window
    // so due turns do not bunch up. Spawner count and the 3-7 turn
    // reload intervals are unchanged.
    const spawners = hazards.filter((h) => h.type === "COIN_SPAWNER");
    if (spawners.length) {
        const shuffled = [...spawners];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        shuffled.forEach((spawner, i) => {
            const interval = spawner.interval ?? 5;
            const offset = Math.floor(((i % 7) * interval) / 7);
            spawner.spawnOffset = offset;
            // Turn 1 is the first programming turn; execution
            // opening checks turnCount + 1, so offset 0 is due at
            // the first execution opening.
            spawner.nextSpawnTurn = 2 + offset;
        });
        let preloadedCount = Math.max(1, Math.round(spawners.length * 0.85));
        if (spawners.length >= 4) {
            preloadedCount = Math.min(preloadedCount, spawners.length - 1);
        }
        const emptyCount = spawners.length - preloadedCount;
        const dist = (a: Position, b: Position) =>
            Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        const empty: typeof spawners = [];
        const candidates = [...shuffled];
        while (empty.length < emptyCount && candidates.length) {
            let bestIndex = 0;
            let bestScore = -Infinity;
            candidates.forEach((spawner, i) => {
                const nearestEmpty = empty.length
                    ? Math.min(...empty.map((other) => dist(spawner.pos, other.pos)))
                    : gridSize;
                const nearestStart = Math.min(
                    ...robotStarts.map((start) => dist(spawner.pos, start))
                );
                const score = nearestEmpty * 10 + Math.min(nearestStart, 4) + Math.random() * 0.5;
                if (score > bestScore) {
                    bestScore = score;
                    bestIndex = i;
                }
            });
            empty.push(candidates.splice(bestIndex, 1)[0]);
        }
        for (const spawner of spawners) {
            if (!empty.includes(spawner)) coins.push({ ...spawner.pos });
        }
    }

    return { walls, coins, hazards };
};
