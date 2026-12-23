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

  it("cardHandSize defaults 3, accepts 0-5, rejects out of range, query wins", () => {
    const d = parseCreateGameSettings({}, {});
    expect(d.ok && d.settings.cardHandSize).toBe(3);
    for (const v of [0, 1, 5]) {
      const r = parseCreateGameSettings({}, { cardHandSize: v });
      expect(r.ok && r.settings.cardHandSize).toBe(v);
    }
    for (const v of [-1, 6, 2.5, "x"]) {
      expect(parseCreateGameSettings({}, { cardHandSize: v }).ok).toBe(false);
    }
    const q = parseCreateGameSettings({ cardHandSize: "4" }, { cardHandSize: 1 });
    expect(q.ok && q.settings.cardHandSize).toBe(4);
  });
});
