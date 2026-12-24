import { describe, it, expect } from "vitest";
import { GAME_DEFAULTS, ARCADE_DEFAULTS } from "./defaults";
import { HAZARD_OPTIONS } from "../components/CreateGameModal";

describe("game creation defaults (pinned)", () => {
  it("multiplayer defaults are the unified set", () => {
    expect(GAME_DEFAULTS.gridSize).toBe(12);
    expect(GAME_DEFAULTS.coinsToWin).toBe(10);
    expect(GAME_DEFAULTS.maxPlayers).toBe(4);
    expect(GAME_DEFAULTS.turnSequencing).toBe("INTERLEAVED");
    expect(GAME_DEFAULTS.turnDeadlineHours).toBe(24);
    expect([...GAME_DEFAULTS.specialMoves]).toEqual(["SHOOT", "SHIELD", "BLAST", "MINE", "LASER"]);
    expect(GAME_DEFAULTS.cardHandSize).toBe(3);
  });
  it("default hazards match the dialog options exactly", () => {
    expect([...GAME_DEFAULTS.enabledHazards].sort()).toEqual(
      HAZARD_OPTIONS.map((h) => h.id).sort()
    );
  });
  it("arcade differs only where intended", () => {
    expect(ARCADE_DEFAULTS.botCount).toBe(3);
    expect(ARCADE_DEFAULTS.gridSize).toBe(GAME_DEFAULTS.gridSize);
    expect(ARCADE_DEFAULTS.coinsToWin).toBe(GAME_DEFAULTS.coinsToWin);
    expect(ARCADE_DEFAULTS.cardHandSize).toBe(3);
  });
});
