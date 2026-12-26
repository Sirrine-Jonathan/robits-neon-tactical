import { describe, expect, it } from "vitest";
import { parseCreateGameSettings } from "../netlify/functions/utils/createGameSettings";
import { apiRateLimit, isApiRequest } from "../netlify/functions/utils/rateLimit";

describe("create-game settings validation", () => {
  it("keeps defaults when everything is omitted", () => {
    const r = parseCreateGameSettings({}, {});
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.settings.gridSize).toBe(12);
      expect(r.settings.coinsToWin).toBe(10);
      expect(r.settings.maxPlayers).toBe(4);
      expect(r.settings.turnDeadlineHours).toBe(24);
      expect(r.settings.specialMoves).toEqual([]);
      expect(r.settings.cardHandSize).toBe(3);
      expect(r.settings.enabledCards).toHaveLength(11);
      expect(r.settings.humansOnly).toBe(false);
      expect(r.settings.fillWithBots).toBe(false);
    }
  });

  it("legacy body specials translate to card toggles, Laser included", () => {
    const r = parseCreateGameSettings(
      { maxPlayers: "6", turnDeadlineHours: "48", gridSize: "16" },
      { coinsToWin: 18, specials: ["laser", "mine"] }
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.settings.maxPlayers).toBe(6);
      expect(r.settings.coinsToWin).toBe(18);
      expect(r.settings.turnDeadlineHours).toBe(48);
      expect(r.settings.gridSize).toBe(16);
      expect(r.settings.specialMoves).toEqual([]);
      expect(r.settings.enabledCards).toContain("CARD_MINE");
      expect(r.settings.enabledCards).toContain("CARD_LASER");
      expect(r.settings.enabledCards).toContain("CARD_BACKWARD");
      expect(r.settings.enabledCards).not.toContain("CARD_SHOOT");
    }
  });

  it("accepts specialMoves as a comma string and query wins over body", () => {
    const r = parseCreateGameSettings(
      { specialMoves: "BLAST,SHIELD", coinsToWin: "5" },
      { specials: ["LASER", "MINE"], coinsToWin: 18 }
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.settings.specialMoves).toEqual([]);
      expect(r.settings.enabledCards).toEqual(expect.arrayContaining(["CARD_BLAST", "CARD_SHIELD", "CARD_BACKWARD"]));
      expect(r.settings.enabledCards).not.toContain("CARD_MINE");
      expect(r.settings.coinsToWin).toBe(5);
    }
  });

  it("rejects supplied invalid values instead of defaulting", () => {
    const bad: Array<[any, any]> = [
      [{ coinsToWin: "0" }, {}],
      [{ coinsToWin: "51" }, {}],
      [{ coinsToWin: "abc" }, {}],
      [{}, { coinsToWin: 2.5 }],
      [{ maxPlayers: "1" }, {}],
      [{ maxPlayers: "11" }, {}],
      [{ turnDeadlineHours: "3" }, {}],
      [{ gridSize: "3" }, {}],
      [{ gridSize: "25" }, {}],
      [{}, { specials: ["SHOOT", "SHOOT"] }],
      [{}, { specialMoves: ["SHOOT", "NOPE"] }],
      // An invalid body value is rejected even when the query is valid.
      [{ coinsToWin: "5" }, { coinsToWin: 999 }],
    ];
    for (const [q, b] of bad) {
      const r = parseCreateGameSettings(q, b);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message.length).toBeGreaterThan(0);
    }
  });
});

describe("api rate limiting", () => {
  const apiEvent = (user: string) => ({
    path: "/api/list-games",
    headers: { "x-nf-client-connection-ip": "203.0.113.9" },
    __user: user,
  });

  it("only applies to /api paths, not web app function calls", () => {
    expect(isApiRequest({ path: "/api/list-games" })).toBe(true);
    expect(isApiRequest({ path: "/.netlify/functions/list-games" })).toBe(false);
    const ui = apiRateLimit(
      { path: "/.netlify/functions/list-games", headers: {} },
      "list-games",
      1,
      "ui-user"
    );
    expect(ui.response).toBeNull();
    expect(ui.headers).toEqual({});
  });

  it("returns headers, then 429 with Retry-After past the budget", () => {
    const first = apiRateLimit(apiEvent("u"), "test-endpoint", 2, "rate-user");
    expect(first.response).toBeNull();
    expect(first.headers["X-RateLimit-Limit"]).toBe("2");
    expect(first.headers["X-RateLimit-Remaining"]).toBe("1");
    const second = apiRateLimit(apiEvent("u"), "test-endpoint", 2, "rate-user");
    expect(second.headers["X-RateLimit-Remaining"]).toBe("0");
    const third = apiRateLimit(apiEvent("u"), "test-endpoint", 2, "rate-user");
    expect(third.response?.statusCode).toBe(429);
    expect(third.response?.headers["Retry-After"]).toBeTruthy();
    expect(third.response?.headers["X-RateLimit-Limit"]).toBe("2");
    expect(JSON.parse(third.response?.body || "{}").message).toMatch(/Rate limit/);
    // A different account has its own budget.
    const other = apiRateLimit(apiEvent("v"), "test-endpoint", 2, "other-user");
    expect(other.response).toBeNull();
  });
});
