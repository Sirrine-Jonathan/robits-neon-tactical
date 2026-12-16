import { describe, expect, it } from "vitest";
import { parseCreateGameSettings } from "../../netlify/functions/utils/createGameSettings";

describe("parseCreateGameSettings", () => {
  it("keeps coinsToWin distinct from the 48h turn deadline", () => {
    const r = parseCreateGameSettings(
      { coinsToWin: "10", turnDeadlineHours: "48", gridSize: "12", maxPlayers: "4" },
      {}
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.settings.coinsToWin).toBe(10);
      expect(r.settings.turnDeadlineHours).toBe(48);
    }
  });
});
