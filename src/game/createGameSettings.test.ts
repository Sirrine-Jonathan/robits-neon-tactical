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

  it("cardHandSize defaults 3, accepts 0, 3, 6, rejects out of range, query wins", () => {
    const d = parseCreateGameSettings({}, {});
    expect(d.ok && d.settings.cardHandSize).toBe(3);
    for (const v of [0, 3, 6]) {
      const r = parseCreateGameSettings({}, { cardHandSize: v });
      expect(r.ok && r.settings.cardHandSize).toBe(v);
    }
    for (const v of [-1, 1, 2, 4, 5, 7, 2.5, "x"]) {
      expect(parseCreateGameSettings({}, { cardHandSize: v }).ok).toBe(false);
    }
    const q = parseCreateGameSettings({ cardHandSize: "6" }, { cardHandSize: 3 });
    expect(q.ok && q.settings.cardHandSize).toBe(6);
  });
});
