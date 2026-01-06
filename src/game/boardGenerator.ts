// src/game/boardGenerator.ts
import { Hazard, Position, Direction } from "../../types";
import { GRID_SIZE, DIRECTIONS, isSamePos } from "../../constants";

export const generateBoardElements = (isTest: boolean = false) => {
    const walls: Position[] = [];
    const coins: Position[] = [];
    const hazards: Hazard[] = [];

    if (isTest) {
        // --- DETERMINISTIC TEST BOARD LAYOUT ---
        // Row 0: Free of hazards (y=0)
        
        // Conveyor Chain (Row 1 starts at x=0, y=1)
        hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 1 }, dir: Direction.SOUTH });
        hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 2 }, dir: Direction.SOUTH });
        hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 3 }, dir: Direction.EAST });
        hazards.push({ type: "CONVEYOR", pos: { x: 1, y: 3 }, dir: Direction.SOUTH });

        // Immediate Hazards (Row 1, starting after conveyor chain area)
        hazards.push({ type: "SLICK", pos: { x: 2, y: 1 } });
        hazards.push({ type: "WARP", pos: { x: 3, y: 1 }, targetPos: { x: 3, y: 7 } });
        hazards.push({ type: "WARP", pos: { x: 3, y: 7 }, targetPos: { x: 3, y: 1 } });
        hazards.push({ type: "SHOCK", pos: { x: 4, y: 1 } });

        // Turn-Based Hazards (Execution Order) - MOVED to x=7+ to prevent Magnet pull at x=5
        hazards.push({ type: "MAGNET", pos: { x: 8, y: 1 } });
        hazards.push({ type: "ROTATOR", pos: { x: 9, y: 1 }, clockwise: true });
        hazards.push({ type: "ROTATOR", pos: { x: 10, y: 1 }, clockwise: false });
        hazards.push({ type: "SCRAMBLER", pos: { x: 11, y: 1 } });
        
        // Pushers (moved to row 3 to avoid row 1 clutter)
        hazards.push({ type: "PUSHER", pos: { x: 0, y: 5 }, dir: Direction.NORTH });
        hazards.push({ type: "PUSHER", pos: { x: 1, y: 5 }, dir: Direction.EAST });
        hazards.push({ type: "PUSHER", pos: { x: 2, y: 5 }, dir: Direction.SOUTH });

        // Spawners and initial coins
        hazards.push({ type: "COIN_SPAWNER", pos: { x: 5, y: 5 }, interval: 2 });
        hazards.push({ type: "COIN_SPAWNER", pos: { x: 6, y: 5 }, interval: 2 });
        coins.push({ x: 5, y: 0 });
        coins.push({ x: 6, y: 0 });

        return { walls, coins, hazards };
    }

    // --- STANDARD RANDOM BOARD LOGIC ---
    const robotStarts: Position[] = [
      { x: 0, y: 0 },
      { x: GRID_SIZE - 1, y: 0 },
      { x: 0, y: GRID_SIZE - 1 },
      { x: GRID_SIZE - 1, y: GRID_SIZE - 1 },
    ];

    const occupied = (p: Position) =>
      walls.some((w) => isSamePos(w, p)) ||
      coins.some((c) => isSamePos(c, p)) ||
      hazards.some((h) => isSamePos(h.pos, p)) ||
      robotStarts.some((rs) => isSamePos(rs, p));

    for (let i = 0; i < GRID_SIZE * GRID_SIZE * 0.05; i++) {
      const pos = { x: Math.floor(Math.random() * GRID_SIZE), y: Math.floor(Math.random() * GRID_SIZE) };
      if (!occupied(pos)) walls.push(pos);
    }

    while (coins.length < 12) {
      const pos = { x: Math.floor(Math.random() * GRID_SIZE), y: Math.floor(Math.random() * GRID_SIZE) };
      if (!occupied(pos)) coins.push(pos);
    }

    const addHazards = (type: Hazard["type"], count: number, extraPropsFactory: () => Partial<Hazard>) => {
      let added = 0; let attempts = 0;
      while (added < count && attempts < 200) {
        const pos = { x: Math.floor(Math.random() * GRID_SIZE), y: Math.floor(Math.random() * GRID_SIZE) };
        if (!occupied(pos)) {
          hazards.push({ type, pos, ...extraPropsFactory() });
          added++;
        }
        attempts++;
      }
    };

    addHazards("COIN_SPAWNER", 12, () => ({ interval: Math.random() > 0.5 ? 2 : 3 }));
    addHazards("EXPRESS_CONVEYOR", 8, () => ({ dir: Math.floor(Math.random() * 4) as Direction }));
    addHazards("CONVEYOR", 10, () => ({ dir: Math.floor(Math.random() * 4) as Direction }));
    addHazards("ROTATOR", 8, () => ({ clockwise: Math.random() > 0.5 }));
    addHazards("PUSHER", 6, () => ({ dir: Math.floor(Math.random() * 4) as Direction }));
    addHazards("SLICK", 8, () => ({}));
    addHazards("SHOCK", 6, () => ({}));
    addHazards("SCRAMBLER", 6, () => ({}));
    addHazards("MAGNET", 4, () => ({}));

    for (let i = 0; i < 3; i++) {
      const p1 = { x: Math.floor(Math.random() * GRID_SIZE), y: Math.floor(Math.random() * GRID_SIZE) };
      const p2 = { x: Math.floor(Math.random() * GRID_SIZE), y: Math.floor(Math.random() * GRID_SIZE) };
      if (!occupied(p1) && !occupied(p2)) {
        hazards.push({ type: "WARP", pos: p1, targetPos: p2 });
        hazards.push({ type: "WARP", pos: p2, targetPos: p1 });
      }
    }

    return { walls, coins, hazards };
};