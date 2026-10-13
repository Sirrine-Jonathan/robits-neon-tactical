import { describe, expect, it } from "vitest";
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
});
