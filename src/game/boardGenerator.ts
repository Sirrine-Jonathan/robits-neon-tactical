// src/game/boardGenerator.ts
import { Hazard, Position, Direction } from "../../types";
import { GRID_SIZE, DIRECTIONS, isSamePos } from "../../constants";

export const generateBoardElements = (isTest: boolean = false) => {
    const walls: Position[] = [];
    const coins: Position[] = [];
    const hazards: Hazard[] = [];

    if (isTest) {
        // --- DETERMINISTIC TEST BOARD LAYOUT (One hazard per tile) ---
        
        // ROW 1: Movement & Instant Hazards
        // Conveyor chain: (0,1)S -> (0,2)S -> (0,3)E -> (1,3)S -> (1,4)
        hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 1 }, dir: Direction.SOUTH });
        hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 2 }, dir: Direction.SOUTH });
        hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 3 }, dir: Direction.EAST });
        hazards.push({ type: "CONVEYOR", pos: { x: 1, y: 3 }, dir: Direction.SOUTH });

        hazards.push({ type: "SLICK", pos: { x: 2, y: 1 } });
        hazards.push({ type: "WARP", pos: { x: 5, y: 3 }, targetPos: { x: 5, y: 7 } });
        hazards.push({ type: "WARP", pos: { x: 5, y: 7 }, targetPos: { x: 5, y: 3 } });
        hazards.push({ type: "SHOCK", pos: { x: 4, y: 1 } });
        hazards.push({ type: "ROTATOR", pos: { x: 6, y: 1 }, clockwise: true });

        // ROW 3: Orientation Hazards
        hazards.push({ type: "ROTATOR", pos: { x: 6, y: 3 }, clockwise: true });
        hazards.push({ type: "ROTATOR", pos: { x: 7, y: 3 }, clockwise: false });
        hazards.push({ type: "SCRAMBLER", pos: { x: 8, y: 3 } });
        hazards.push({ type: "ROTATOR", pos: { x: 9, y: 3 }, clockwise: true });

        // ROW 4: Conveyor Interactions
        // EXPRESS (0,4)E moves 2 tiles to (2,4) -> STANDARD (2,4)E moves 1 tile to (3,4)
        hazards.push({ type: "EXPRESS_CONVEYOR", pos: { x: 0, y: 4 }, dir: Direction.EAST });
        hazards.push({ type: "CONVEYOR", pos: { x: 2, y: 4 }, dir: Direction.EAST });

        // ROW 5: Interaction
        hazards.push({ type: "MAGNET", pos: { x: 5, y: 5 } });

        // ROW 6: Displacement
        hazards.push({ type: "PUSHER", pos: { x: 4, y: 6 }, dir: Direction.SOUTH });
        hazards.push({ type: "PUSHER", pos: { x: 5, y: 6 }, dir: Direction.NORTH });

        // ROW 7: Spawners
        hazards.push({ type: "COIN_SPAWNER", pos: { x: 0, y: 7 }, interval: 2 });

        return { 
            walls: [], 
            coins: [{ x: 5, y: 0 }, { x: 6, y: 0 }], 
            hazards 
        };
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
    
    const isTooCloseToAnotherMagnet = (pos: Position) => {
        return hazards.some(h => h.type === "MAGNET" && 
            Math.abs(h.pos.x - pos.x) <= 3 && 
            Math.abs(h.pos.y - pos.y) <= 3
        );
    };

    let magnetsAdded = 0;
    let magnetAttempts = 0;
    while (magnetsAdded < 4 && magnetAttempts < 200) {
        const pos = { x: Math.floor(Math.random() * GRID_SIZE), y: Math.floor(Math.random() * GRID_SIZE) };
        if (!occupied(pos) && !isTooCloseToAnotherMagnet(pos)) {
            hazards.push({ type: "MAGNET", pos });
            magnetsAdded++;
        }
        magnetAttempts++;
    }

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