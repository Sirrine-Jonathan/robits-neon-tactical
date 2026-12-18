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

  it("distributes hazards evenly among enabled types and always includes spawners", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.314159);
    try {
      const { hazards } = generateBoardElements(false, 12, ["CONVEYOR", "SLICK"]);
      const counts = hazards.reduce<Record<string, number>>((result, hazard) => {
        result[hazard.type] = (result[hazard.type] ?? 0) + 1;
        return result;
      }, {});

      expect(Object.keys(counts).sort()).toEqual(["COIN_SPAWNER", "CONVEYOR", "SLICK"]);
      expect(counts.COIN_SPAWNER).toBeGreaterThan(0);
      expect(Math.max(...Object.values(counts)) - Math.min(...Object.values(counts))).toBeLessThanOrEqual(1);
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

  it("places conveyors in chains of 3 or 4 chained belts", () => {
    const deltas = [
      { dx: 0, dy: -1 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: -1, dy: 0 },
    ];
    let chained = 0;
    let total = 0;
    let longest = 0;
    for (let board = 0; board < 25; board++) {
      const conveyors = generateBoardElements(false, 12).hazards.filter(
        ({ type }) => type === "CONVEYOR"
      );
      total += conveyors.length;
      const byPos = new Map(conveyors.map((c) => [`${c.pos.x},${c.pos.y}`, c]));
      for (const conveyor of conveyors) {
        // Follow the belt forward while the next tile is a conveyor
        // pointing the same way.
        let length = 1;
        let pos = conveyor.pos;
        for (;;) {
          const delta = deltas[conveyor.dir!];
          const next = byPos.get(`${pos.x + delta.dx},${pos.y + delta.dy}`);
          if (!next || next.dir !== conveyor.dir) break;
          length++;
          pos = next.pos;
        }
        longest = Math.max(longest, length);
        // In a chain if it points into a same-direction belt or is
        // pointed into by one.
        const delta = deltas[conveyor.dir!];
        const prev = byPos.get(`${conveyor.pos.x - delta.dx},${conveyor.pos.y - delta.dy}`);
        if (length > 1 || (prev && prev.dir === conveyor.dir)) chained++;
      }
    }
    expect(total).toBeGreaterThan(0);
    expect(longest).toBeGreaterThanOrEqual(3);
    // Nearly every belt belongs to a chain (board validation may
    // rarely clear a tile).
    expect(chained / total).toBeGreaterThan(0.8);
  });
});

describe("coin economy", () => {
  it("all coins come from spawners, some start spawned and some count down", () => {
    for (let board = 0; board < 10; board++) {
      const { coins, hazards } = generateBoardElements(false, 12);
      const spawners = hazards.filter((h) => h.type === "COIN_SPAWNER");
      expect(spawners.length).toBeGreaterThan(1);
      for (const coin of coins) {
        expect(spawners.some((h) => h.pos.x === coin.x && h.pos.y === coin.y)).toBe(true);
      }
      expect(coins.length).toBeGreaterThan(0);
      expect(coins.length).toBeLessThan(spawners.length);
    }
    const testBoard = generateBoardElements(true, 12);
    const testSpawners = testBoard.hazards.filter((h) => h.type === "COIN_SPAWNER");
    for (const coin of testBoard.coins) {
      expect(testSpawners.some((h) => h.pos.x === coin.x && h.pos.y === coin.y)).toBe(true);
    }
  });
});
