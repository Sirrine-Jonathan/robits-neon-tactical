import { describe, expect, it } from "vitest";
import { generateBoardElements, getBotStartPositions } from "./boardGenerator";

describe("getBotStartPositions", () => {
  it.each([4, 8, 12, 20])("returns nine distinct, in-bounds bot starts for a %ix%i board", (gridSize) => {
    const starts = getBotStartPositions(gridSize);

    expect(starts).toHaveLength(9);
    expect(new Set(starts.map(({ x, y }) => `${x},${y}`)).size).toBe(9);
    expect(starts.every(({ x, y }) => x >= 0 && x < gridSize && y >= 0 && y < gridSize)).toBe(true);
    expect(starts).not.toContainEqual({ x: 0, y: 0 });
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
