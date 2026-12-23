import { describe, expect, it, vi } from "vitest";
import {
  generateBoardElements,
  getArenaStartPositions,
  getBotStartPositions,
  getFacingTowardCenter,
} from "./boardGenerator";
import { Direction } from "../types";

describe("getBotStartPositions", () => {
  it.each([4, 8, 12, 20])("returns nine distinct, in-bounds bot starts for a %ix%i board", (gridSize) => {
    const starts = getBotStartPositions(gridSize);

    expect(starts).toHaveLength(9);
    expect(new Set(starts.map(({ x, y }) => `${x},${y}`)).size).toBe(9);
    expect(starts.every(({ x, y }) => x >= 0 && x < gridSize && y >= 0 && y < gridSize)).toBe(true);
    expect(starts).not.toContainEqual({ x: 0, y: 0 });
  });

  describe("arena start positions", () => {
    it.each([4, 8, 12, 20])("spreads players around the %ix%i perimeter facing inward", (gridSize) => {
      const starts = getArenaStartPositions(gridSize);
      const perimeterLength = gridSize * 4 - 4;
      const perimeter = [
        ...Array.from({ length: gridSize }, (_, x) => ({ x, y: 0 })),
        ...Array.from({ length: gridSize - 1 }, (_, index) => ({ x: gridSize - 1, y: index + 1 })),
        ...Array.from({ length: gridSize - 1 }, (_, index) => ({ x: gridSize - index - 2, y: gridSize - 1 })),
        ...Array.from({ length: gridSize - 2 }, (_, index) => ({ x: 0, y: gridSize - index - 2 })),
      ];
      const perimeterIndices = starts.map(({ x, y }) =>
        perimeter.findIndex((position) => position.x === x && position.y === y)
      );
      const gaps = perimeterIndices.map((index, i) =>
        ((perimeterIndices[(i + 1) % perimeterIndices.length] - index + perimeterLength) % perimeterLength)
      );

      expect(starts).toHaveLength(10);
      expect(new Set(starts.map(({ x, y }) => `${x},${y}`)).size).toBe(10);
      expect(starts.every(({ x, y }) =>
        x === 0 || y === 0 || x === gridSize - 1 || y === gridSize - 1
      )).toBe(true);
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
      expect(starts.every((position) => {
        const dx = (gridSize - 1) / 2 - position.x;
        const dy = (gridSize - 1) / 2 - position.y;
        const direction = [
          { x: 0, y: -1 },
          { x: 1, y: 0 },
          { x: 0, y: 1 },
          { x: -1, y: 0 },
        ][getFacingTowardCenter(position, gridSize) as Direction];
        return dx * direction.x + dy * direction.y > 0;
      })).toBe(true);
      expect(perimeterLength).toBeGreaterThanOrEqual(starts.length);
    });
  });

  it.each([4, 8])("reserves robot starts when generating a %ix%i board", (gridSize) => {
    const { walls, coins, hazards } = generateBoardElements(false, gridSize);
    const occupiedByObjects = [...walls, ...coins, ...hazards.map(({ pos }) => pos)];

    expect(occupiedByObjects.some(({ x, y }) => x === 0 && y === 0)).toBe(false);
    expect(getBotStartPositions(gridSize).some((start) =>
      occupiedByObjects.some(({ x, y }) => x === start.x && y === start.y)
    )).toBe(false);
  });

  it("never generates removed turn-end hazards, even when requested", () => {
    const { hazards } = generateBoardElements(false, 12, [
      "ROTATOR", "PUSHER", "SCRAMBLER", "MAGNET",
    ]);
    const types = new Set(hazards.map((h) => h.type));
    expect(types.has("ROTATOR" as never)).toBe(false);
    expect(types.has("PUSHER" as never)).toBe(false);
    expect(types.has("SCRAMBLER" as never)).toBe(false);
    expect(types.has("MAGNET")).toBe(true);
    const testBoard = generateBoardElements(true, 12);
    expect(
      testBoard.hazards.some((h) =>
        ["ROTATOR", "ROTATOR_CW", "ROTATOR_CCW", "PUSHER", "SCRAMBLER"].includes(h.type)
      )
    ).toBe(false);
  });

  it("gives spawners double density among enabled types", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.314159);
    try {
      const { hazards } = generateBoardElements(false, 12, ["CONVEYOR", "SLICK"]);
      const counts = hazards.reduce<Record<string, number>>((result, hazard) => {
        result[hazard.type] = (result[hazard.type] ?? 0) + 1;
        return result;
      }, {});

      expect(Object.keys(counts).sort()).toEqual(["COIN_SPAWNER", "CONVEYOR", "SLICK"]);
      expect(counts.COIN_SPAWNER).toBeGreaterThan(counts.SLICK);
      expect(counts.COIN_SPAWNER).toBeGreaterThanOrEqual(counts.CONVEYOR);
    } finally {
      random.mockRestore();
    }
  });

  it("generates only required spawners when every optional hazard is disabled", () => {
    const { hazards } = generateBoardElements(false, 12, []);

    expect(hazards.length).toBeGreaterThan(0);
    expect(hazards.every(({ type }) => type === "COIN_SPAWNER")).toBe(true);
  });

  it("scales hazard counts with board size and the number of enabled types", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.314159);
    try {
      const countConveyors = (gridSize: number, enabledHazards: string[]) =>
        generateBoardElements(false, gridSize, enabledHazards).hazards
          .filter(({ type }) => type === "CONVEYOR").length;

      const smallBoard = countConveyors(8, ["CONVEYOR"]);
      const largeBoard = countConveyors(12, ["CONVEYOR"]);
      const withMoreTypes = countConveyors(12, ["CONVEYOR", "SLICK"]);

      expect(largeBoard).toBeGreaterThan(smallBoard);
      expect(withMoreTypes).toBeLessThan(largeBoard);
    } finally {
      random.mockRestore();
    }
  });

  it("places conveyors in larger chains that turn and never point head-on", () => {
    const deltas = [
      { dx: 0, dy: -1 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: -1, dy: 0 },
    ];
    let chained = 0;
    let total = 0;
    let longest = 0;
    let turnsSeen = 0;
    for (let board = 0; board < 25; board++) {
      const conveyors = generateBoardElements(false, 12).hazards.filter(
        ({ type }) => type === "CONVEYOR"
      );
      total += conveyors.length;
      const byPos = new Map(conveyors.map((c) => [`${c.pos.x},${c.pos.y}`, c]));
      for (const conveyor of conveyors) {
        const delta = deltas[conveyor.dir!];
        const next = byPos.get(`${conveyor.pos.x + delta.dx},${conveyor.pos.y + delta.dy}`);
        // Never head-on: the belt ahead never points back at us.
        if (next) {
          const nextDelta = deltas[next.dir!];
          expect(
            next.pos.x + nextDelta.dx === conveyor.pos.x &&
              next.pos.y + nextDelta.dy === conveyor.pos.y
          ).toBe(false);
          chained++;
          if (next.dir !== conveyor.dir) turnsSeen++;
        }
        // Follow the chain forward through turns.
        let length = 1;
        let pos = conveyor.pos;
        let dir = conveyor.dir!;
        const seen = new Set([`${pos.x},${pos.y}`]);
        for (;;) {
          const d = deltas[dir];
          const ahead = byPos.get(`${pos.x + d.dx},${pos.y + d.dy}`);
          if (!ahead || seen.has(`${ahead.pos.x},${ahead.pos.y}`)) break;
          seen.add(`${ahead.pos.x},${ahead.pos.y}`);
          length++;
          pos = ahead.pos;
          dir = ahead.dir!;
        }
        longest = Math.max(longest, length);
      }
    }
    expect(total).toBeGreaterThan(0);
    expect(longest).toBeGreaterThanOrEqual(5);
    expect(turnsSeen).toBeGreaterThan(0);
    expect(chained / total).toBeGreaterThan(0.6);
  });


  it("never generates a conveyor cycle or a belt exiting into a wall/edge", () => {
    const deltas = [
      { dx: 0, dy: -1 }, { dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 },
    ];
    for (let board = 0; board < 300; board++) {
      const { walls, hazards } = generateBoardElements(false, 12);
      const conveyors = hazards.filter(({ type }) => type === "CONVEYOR");
      const byPos = new Map(conveyors.map((c) => [`${c.pos.x},${c.pos.y}`, c]));
      const wallSet = new Set(walls.map((w) => `${w.x},${w.y}`));
      for (const conveyor of conveyors) {
        // Following belts from any tile must terminate off the
        // belts, never revisit a tile (a cycle traps a robot).
        const seen = new Set<string>();
        let current: typeof conveyor | undefined = conveyor;
        while (current) {
          const key = `${current.pos.x},${current.pos.y}`;
          expect(seen.has(key)).toBe(false);
          seen.add(key);
          const d = deltas[current.dir!];
          const nextPos = { x: current.pos.x + d.dx, y: current.pos.y + d.dy };
          expect(nextPos.x).toBeGreaterThanOrEqual(0);
          expect(nextPos.x).toBeLessThan(12);
          expect(nextPos.y).toBeGreaterThanOrEqual(0);
          expect(nextPos.y).toBeLessThan(12);
          expect(wallSet.has(`${nextPos.x},${nextPos.y}`)).toBe(false);
          current = byPos.get(`${nextPos.x},${nextPos.y}`);
        }
      }
    }
  });


  it("keeps every start and coin spawner reachable through non-wall tiles", () => {
    for (let board = 0; board < 300; board++) {
      const { walls, hazards } = generateBoardElements(false, 12);
      const wallSet = new Set(walls.map((w) => `${w.x},${w.y}`));
      const starts = getArenaStartPositions(12);
      const seen = new Set([`${starts[0].x},${starts[0].y}`]);
      const queue = [starts[0]];
      while (queue.length) {
        const p = queue.pop()!;
        for (const d of [{x:0,y:-1},{x:1,y:0},{x:0,y:1},{x:-1,y:0}]) {
          const n = { x: p.x + d.x, y: p.y + d.y };
          const key = `${n.x},${n.y}`;
          if (n.x < 0 || n.x >= 12 || n.y < 0 || n.y >= 12 || wallSet.has(key) || seen.has(key)) continue;
          seen.add(key);
          queue.push(n);
        }
      }
      for (const start of starts) expect(seen.has(`${start.x},${start.y}`)).toBe(true);
      for (const spawner of hazards.filter((h) => h.type === "COIN_SPAWNER")) {
        expect(seen.has(`${spawner.pos.x},${spawner.pos.y}`)).toBe(true);
      }
    }
  });

  it("spreads warp pairs far apart so like colors cross the board", () => {
    let pairs = 0;
    let minDistance = Infinity;
    let totalDistance = 0;
    for (let board = 0; board < 300; board++) {
      const warps = generateBoardElements(false, 12).hazards.filter(
        ({ type }) => type === "WARP"
      );
      expect(warps.length % 2).toBe(0);
      const seen = new Set<string>();
      for (const warp of warps) {
        const key = `${warp.pos.x},${warp.pos.y}`;
        if (seen.has(key)) continue;
        expect(warp.targetPos).toBeDefined();
        const target = warp.targetPos!;
        seen.add(key);
        seen.add(`${target.x},${target.y}`);
        // Reciprocal pair exists.
        expect(
          warps.some(
            (other) =>
              other.pos.x === target.x &&
              other.pos.y === target.y &&
              other.targetPos?.x === warp.pos.x &&
              other.targetPos?.y === warp.pos.y
          )
        ).toBe(true);
        const distance =
          Math.abs(target.x - warp.pos.x) + Math.abs(target.y - warp.pos.y);
        pairs++;
        totalDistance += distance;
        minDistance = Math.min(minDistance, distance);
      }
    }
    expect(pairs).toBeGreaterThan(0);
    // Three quarters of the 11-tile board span, rounded up.
    expect(minDistance).toBeGreaterThanOrEqual(9);
    expect(totalDistance / pairs).toBeGreaterThanOrEqual(12);
  });

  it("never generates magnets within Chebyshev distance 1 of each other", () => {
    // Deterministic seeds across board sizes, including a
    // magnets-only board where magnets take a much larger share
    // of the hazard budget and spacing is hardest to keep.
    const mulberry32 = (seed: number) => () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let boardsWithMultipleMagnets = 0;
    for (const gridSize of [6, 8, 12, 16, 20]) {
      for (let seed = 1; seed <= 15; seed++) {
        for (const enabledHazards of [undefined, ["MAGNET"]] as const) {
          const random = vi
            .spyOn(Math, "random")
            .mockImplementation(mulberry32(seed * 1000 + gridSize));
          try {
            const magnets = generateBoardElements(
              false,
              gridSize,
              enabledHazards ? [...enabledHazards] : undefined
            ).hazards.filter(({ type }) => type === "MAGNET");
            if (magnets.length > 1) boardsWithMultipleMagnets++;
            for (let i = 0; i < magnets.length; i++) {
              for (let j = i + 1; j < magnets.length; j++) {
                const chebyshev = Math.max(
                  Math.abs(magnets[i].pos.x - magnets[j].pos.x),
                  Math.abs(magnets[i].pos.y - magnets[j].pos.y)
                );
                expect(
                  chebyshev,
                  `grid ${gridSize} seed ${seed} magnets at ` +
                    `${magnets[i].pos.x},${magnets[i].pos.y} and ` +
                    `${magnets[j].pos.x},${magnets[j].pos.y}`
                ).toBeGreaterThan(1);
              }
            }
          } finally {
            random.mockRestore();
          }
        }
      }
    }
    expect(boardsWithMultipleMagnets).toBeGreaterThan(75);
    // 150 generated boards; generous timeout for shared CI CPUs.
  }, 30000);

  it("spawner reload intervals are 3-7 turns", () => {
    for (let board = 0; board < 10; board++) {
      const spawners = generateBoardElements(false, 12).hazards.filter(
        ({ type }) => type === "COIN_SPAWNER"
      );
      expect(spawners.length).toBeGreaterThan(3);
      for (const spawner of spawners) {
        expect(spawner.interval).toBeGreaterThanOrEqual(3);
        expect(spawner.interval).toBeLessThanOrEqual(7);
      }
    }
  });
});

describe("coin economy", () => {
  it("all coins come from spawners, most start preloaded and at least one counts down", () => {
    for (let board = 0; board < 10; board++) {
      const { coins, hazards } = generateBoardElements(false, 12);
      const spawners = hazards.filter((h) => h.type === "COIN_SPAWNER");
      expect(spawners.length).toBeGreaterThan(1);
      for (const coin of coins) {
        expect(spawners.some((h) => h.pos.x === coin.x && h.pos.y === coin.y)).toBe(true);
      }
      expect(coins.length).toBeGreaterThan(spawners.length / 2);
      expect(coins.length).toBeLessThan(spawners.length);
    }
    const testBoard = generateBoardElements(true, 12);
    const testSpawners = testBoard.hazards.filter((h) => h.type === "COIN_SPAWNER");
    for (const coin of testBoard.coins) {
      expect(testSpawners.some((h) => h.pos.x === coin.x && h.pos.y === coin.y)).toBe(true);
    }
  });
});
