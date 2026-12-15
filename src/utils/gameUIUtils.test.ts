import { describe, expect, it } from "vitest";
import { getTileDescription } from "./gameUIUtils";

describe("getTileDescription", () => {
  it("reports the number of turns until a spawner produces a coin", () => {
    const description = getTileDescription(
      { x: 1, y: 1 },
      false,
      false,
      {
        type: "COIN_SPAWNER",
        pos: { x: 1, y: 1 },
        interval: 5,
        nextSpawnTurn: 10,
      },
      undefined,
      7
    );

    expect(description).toContain("Next coin in 3 turns");
    expect(description).not.toContain("turn 10");
  });

  it("uses the remaining turn count for a not-yet-initialized schedule", () => {
    const description = getTileDescription(
      { x: 1, y: 1 },
      false,
      false,
      {
        type: "COIN_SPAWNER",
        pos: { x: 1, y: 1 },
        interval: 5,
        spawnOffset: 0,
      },
      undefined,
      7
    );

    expect(description).toContain("Next coin in 1 turn");
  });
});
