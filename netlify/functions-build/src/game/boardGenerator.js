// src/game/boardGenerator.ts
import { Direction } from "../../types";
import { GRID_SIZE, DIRECTIONS, isSamePos } from "../../constants";
export const generateBoardElements = () => {
    const walls = [];
    const coins = [];
    const hazards = [];
    const robotStarts = [
        { x: 0, y: 0 },
        { x: GRID_SIZE - 1, y: 0 },
        { x: 0, y: GRID_SIZE - 1 },
        { x: GRID_SIZE - 1, y: GRID_SIZE - 1 },
    ];
    const occupied = (p) => walls.some((w) => isSamePos(w, p)) ||
        coins.some((c) => isSamePos(c, p)) ||
        hazards.some((h) => isSamePos(h.pos, p)) ||
        robotStarts.some((rs) => isSamePos(rs, p));
    // 1. Walls (Minimal)
    for (let i = 0; i < GRID_SIZE * GRID_SIZE * 0.05; i++) {
        // Reduced wall density
        const pos = {
            x: Math.floor(Math.random() * GRID_SIZE),
            y: Math.floor(Math.random() * GRID_SIZE),
        };
        if (!occupied(pos))
            walls.push(pos);
    }
    // 2. Initial Coins (Reduced)
    while (coins.length < 12) {
        // Started with fewer coins
        const pos = {
            x: Math.floor(Math.random() * GRID_SIZE),
            y: Math.floor(Math.random() * GRID_SIZE),
        };
        if (!occupied(pos))
            coins.push(pos);
    }
    // 3. Forced Hazards (Specific Types)
    const addHazards = (type, count, extraPropsFactory) => {
        let added = 0;
        let attempts = 0;
        while (added < count && attempts < 200) {
            const pos = {
                x: Math.floor(Math.random() * GRID_SIZE),
                y: Math.floor(Math.random() * GRID_SIZE),
            };
            if (!occupied(pos)) {
                hazards.push({ type, pos, ...extraPropsFactory() });
                added++;
            }
            attempts++;
        }
    };
    // Coin Spawners
    addHazards("COIN_SPAWNER", 12, () => ({
        interval: Math.random() > 0.5 ? 2 : 3,
    }));
    // Express Conveyors
    addHazards("EXPRESS_CONVEYOR", 8, () => ({
        dir: Math.floor(Math.random() * 4),
    }));
    // Standard Hazards
    addHazards("CONVEYOR", 10, () => ({
        dir: Math.floor(Math.random() * 4),
    }));
    addHazards("ROTATOR", 8, () => ({ clockwise: Math.random() > 0.5 }));
    addHazards("PUSHER", 6, () => ({
        dir: Math.floor(Math.random() * 4),
    }));
    addHazards("SLICK", 8, () => ({}));
    addHazards("SHOCK", 6, () => ({}));
    addHazards("SCRAMBLER", 6, () => ({}));
    addHazards("MAGNET", 4, () => ({}));
    // Warps
    for (let i = 0; i < 3; i++) {
        const p1 = {
            x: Math.floor(Math.random() * GRID_SIZE),
            y: Math.floor(Math.random() * GRID_SIZE),
        };
        const p2 = {
            x: Math.floor(Math.random() * GRID_SIZE),
            y: Math.floor(Math.random() * GRID_SIZE),
        };
        if (!occupied(p1) && !occupied(p2)) {
            hazards.push({ type: "WARP", pos: p1, targetPos: p2 });
            hazards.push({ type: "WARP", pos: p2, targetPos: p1 });
        }
    }
    // 4. Fill ALL remaining empty spots with random hazards
    for (let x = 0; x < GRID_SIZE; x++) {
        for (let y = 0; y < GRID_SIZE; y++) {
            const pos = { x, y };
            if (!occupied(pos)) {
                // Weighted random selection for filler hazards
                const rand = Math.random();
                if (rand < 0.3) {
                    // Anti-Collision Logic: Don't point at a neighbor that points at us
                    let validDirs = [
                        Direction.NORTH,
                        Direction.EAST,
                        Direction.SOUTH,
                        Direction.WEST,
                    ];
                    validDirs = validDirs.filter((d) => {
                        const neighborPos = {
                            x: pos.x + DIRECTIONS[d].dx,
                            y: pos.y + DIRECTIONS[d].dy,
                        };
                        const neighbor = hazards.find((h) => isSamePos(h.pos, neighborPos));
                        if (neighbor &&
                            (neighbor.type === "CONVEYOR" ||
                                neighbor.type === "EXPRESS_CONVEYOR") &&
                            neighbor.dir !== undefined) {
                            const neighborTarget = {
                                x: neighborPos.x + DIRECTIONS[neighbor.dir].dx,
                                y: neighborPos.y + DIRECTIONS[neighbor.dir].dy,
                            };
                            if (isSamePos(neighborTarget, pos))
                                return false;
                        }
                        return true;
                    });
                    const dir = validDirs.length > 0
                        ? validDirs[Math.floor(Math.random() * validDirs.length)]
                        : Math.floor(Math.random() * 4);
                    hazards.push({
                        type: "CONVEYOR",
                        pos,
                        dir,
                    });
                }
                else if (rand < 0.5) {
                    hazards.push({
                        type: "ROTATOR",
                        pos,
                        clockwise: Math.random() > 0.5,
                    });
                }
                else if (rand < 0.6) {
                    hazards.push({ type: "SLICK", pos });
                }
                else if (rand < 0.7) {
                    hazards.push({ type: "SHOCK", pos });
                }
                else if (rand < 0.8) {
                    hazards.push({ type: "SCRAMBLER", pos });
                }
                else if (rand < 0.9) {
                    // More express conveyors
                    // Anti-Collision Logic: Don't point at a neighbor that points at us
                    let validDirs = [
                        Direction.NORTH,
                        Direction.EAST,
                        Direction.SOUTH,
                        Direction.WEST,
                    ];
                    validDirs = validDirs.filter((d) => {
                        const neighborPos = {
                            x: pos.x + DIRECTIONS[d].dx,
                            y: pos.y + DIRECTIONS[d].dy,
                        };
                        const neighbor = hazards.find((h) => isSamePos(h.pos, neighborPos));
                        if (neighbor &&
                            (neighbor.type === "CONVEYOR" ||
                                neighbor.type === "EXPRESS_CONVEYOR") &&
                            neighbor.dir !== undefined) {
                            const neighborTarget = {
                                x: neighborPos.x + DIRECTIONS[neighbor.dir].dx,
                                y: neighborPos.y + DIRECTIONS[neighbor.dir].dy,
                            };
                            if (isSamePos(neighborTarget, pos))
                                return false;
                        }
                        return true;
                    });
                    const dir = validDirs.length > 0
                        ? validDirs[Math.floor(Math.random() * validDirs.length)]
                        : Math.floor(Math.random() * 4);
                    hazards.push({
                        type: "EXPRESS_CONVEYOR",
                        pos,
                        dir,
                    });
                }
                else {
                    hazards.push({
                        type: "PUSHER",
                        pos,
                        dir: Math.floor(Math.random() * 4),
                    });
                }
            }
        }
    }
    return { walls, coins, hazards };
};
