import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./authService", () => ({
  registerUser: vi.fn(async () => ({
    user: { userId: "u1", username: "bot" },
    verificationRequired: false,
  })),
  loginUser: vi.fn(async () => ({ user: { userId: "u1", username: "bot" } })),
  logoutUser: vi.fn(async () => {}),
  getAuthToken: vi.fn(() => "test-token"),
}));

import { WEBMCP_TOOLS } from "./webmcp";

const tool = (name: string) => {
  const t = WEBMCP_TOOLS.find((x) => x.name === name);
  if (!t) throw new Error(`missing tool ${name}`);
  return t as any;
};

let fetchMock: any;
beforeEach(() => {
  fetchMock = vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ gameId: 42 }),
  }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("webmcp tool set", () => {
  it("exposes exactly the 15 documented tools", () => {
    expect(WEBMCP_TOOLS.map((t) => t.name)).toEqual([
      "robits_create_account",
      "robits_sign_in",
      "robits_sign_out",
      "robits_list_games",
      "robits_create_game",
      "robits_join_game",
      "robits_start_game",
      "robits_get_game_state",
      "robits_submit_moves",
      "robits_add_friend",
      "robits_list_friends",
      "robits_search_users",
      "robits_invite_player",
      "robits_notifications",
      "robits_create_rematch",
    ]);
  });

  it("create_game schema matches server limits including gridSize and valid defaults", () => {
    const schema = tool("robits_create_game").inputSchema;
    expect(Object.keys(schema.properties).sort()).toEqual([
      "cardHandSize",
      "coinsToWin",
      "enabledCards",
      "gridSize",
      "maxPlayers",
      "specials",
      "turnDeadlineHours",
    ]);
    expect(schema.properties.maxPlayers).toMatchObject({ minimum: 2, maximum: 10, default: 2 });
    expect(schema.properties.coinsToWin).toMatchObject({ minimum: 1, maximum: 18, default: 10 });
    expect(schema.properties.gridSize).toMatchObject({ minimum: 4, maximum: 24, default: 12 });
    expect(schema.properties.turnDeadlineHours.enum).toEqual([1, 6, 12, 24, 48, 72, 168]);
    expect(schema.properties.turnDeadlineHours.default).toBe(24);
    expect(schema.properties.specials.default).toBeUndefined(); // legacy translation input only
    expect(schema.properties.cardHandSize.enum).toEqual([0, 3, 6]);
    expect(schema.properties.enabledCards.items.enum).toHaveLength(11);
    expect(schema.properties.enabledCards.items.enum).toEqual(expect.arrayContaining(["CARD_BACKWARD", "CARD_SHOOT", "CARD_SHIELD", "CARD_BLAST", "CARD_MINE", "CARD_LASER"]));
    expect(schema.properties.specials).toMatchObject({ minItems: 0, maxItems: 5, uniqueItems: true });
    expect(schema.properties.specials.items.enum).toEqual([
      "SHOOT",
      "SHIELD",
      "BLAST",
      "MINE",
      "LASER",
    ]);
    expect(tool("robits_create_game").description).not.toMatch(/mirror the create-game form/);
  });

  it("create_game sends legacy specials for server translation and settings in the body", async () => {
    const result = await tool("robits_create_game").execute({
      maxPlayers: 6,
      coinsToWin: 18,
      gridSize: 16,
      turnDeadlineHours: 48,
      specials: ["laser", "mine"],
      enabledCards: ["CARD_SIDESTEP_RIGHT"],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/.netlify/functions/create-game");
    expect(JSON.parse(init.body)).toEqual({
      maxPlayers: 6,
      coinsToWin: 18,
      gridSize: 16,
      turnDeadlineHours: 48,
      specials: ["LASER", "MINE"],
      cardHandSize: 3,
      enabledCards: ["CARD_SIDESTEP_RIGHT"],
      specialMoves: ["LASER", "MINE"],
    });
    expect(result.appliedSettings).toEqual({
      maxPlayers: 6, coinsToWin: 18, gridSize: 16, turnDeadlineHours: 48,
      specials: [], legacySpecials: ["LASER", "MINE"], cardHandSize: 3, enabledCards: ["CARD_SIDESTEP_RIGHT"],
    });
    expect(result.gameUrl).toContain("/game/42");
    expect(result.shareLink).toBe(result.gameUrl);
  });

  it("create_game defaults are valid and invite echoes recipient/game/status", async () => {
    const created = await tool("robits_create_game").execute({});
    expect(created.appliedSettings).toEqual({
      maxPlayers: 2, coinsToWin: 10, gridSize: 12, turnDeadlineHours: 24,
      specials: [], cardHandSize: 3, enabledCards: ["CARD_DOUBLE_FORWARD", "CARD_U_TURN", "CARD_SIDESTEP_LEFT", "CARD_SIDESTEP_RIGHT", "CARD_MAGNET_PULL", "CARD_BACKWARD", "CARD_SHOOT", "CARD_SHIELD", "CARD_BLAST", "CARD_MINE", "CARD_LASER"],
    });
    const invited = await tool("robits_invite_player").execute({
      gameId: 42, targetUserId: "u2",
    });
    expect(invited).toMatchObject({
      gameId: 42, targetUserId: "u2", inviteStatus: "sent",
      recipient: { userId: "u2" },
    });
  });

  it("create_game rejects out-of-range settings before calling the API", async () => {
    await expect(tool("robits_create_game").execute({ maxPlayers: 11 })).rejects.toThrow(/maxPlayers/);
    await expect(tool("robits_create_game").execute({ coinsToWin: 19 })).rejects.toThrow(/coinsToWin/);
    await expect(tool("robits_create_game").execute({ turnDeadlineHours: 3 })).rejects.toThrow(/turnDeadlineHours/);
    await expect(tool("robits_create_game").execute({ gridSize: 3 })).rejects.toThrow(/gridSize/);
    await expect(tool("robits_create_game").execute({ specials: ["SHOOT", "SHOOT"] })).rejects.toThrow(/0-5/);
    await expect(tool("robits_create_game").execute({ specials: ["SHOOT", "NOPE"] })).rejects.toThrow(/0-5/);
    await expect(tool("robits_create_game").execute({ cardHandSize: 5 })).rejects.toThrow(/cardHandSize/);
    await expect(tool("robits_create_game").execute({ cardHandSize: -1 })).rejects.toThrow(/cardHandSize/);
    await expect(tool("robits_create_game").execute({ enabledCards: ["CARD_SIDESTEP_RIGHT", "CARD_SIDESTEP_RIGHT"] })).rejects.toThrow(/enabledCards/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("submit_moves validates the moves array with clear errors", async () => {
    await expect(tool("robits_submit_moves").execute({ gameId: 1, turnNumber: 1 })).rejects.toThrow(/moves must be 1 to 7/);
    await expect(tool("robits_submit_moves").execute({ gameId: 1, turnNumber: 1, moves: [] })).rejects.toThrow(/moves must be 1 to 7/);
    await expect(
      tool("robits_submit_moves").execute({ gameId: 1, turnNumber: 1, moves: Array(8).fill("STAY") })
    ).rejects.toThrow(/1 to 7 commands total/);
    await expect(
      tool("robits_submit_moves").execute({ gameId: 1, turnNumber: 1, moves: ["JUMP"] })
    ).rejects.toThrow(/command types/);
    await expect(
      tool("robits_submit_moves").execute({ gameId: 1, turnNumber: 1, moves: [42] })
    ).rejects.toThrow(/command types/);
    // Laser is a card now: bare LASER is not a constant.
    await expect(
      tool("robits_submit_moves").execute({ gameId: 1, turnNumber: 1, moves: ["LASER"] })
    ).rejects.toThrow(/command types/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("submit_moves maps move strings to {id, type} objects", async () => {
    await tool("robits_submit_moves").execute({
      gameId: 7,
      turnNumber: 3,
      moves: ["MOVE_FORWARD", "stay"],
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/.netlify/functions/submit-moves");
    expect(JSON.parse(init.body)).toEqual({
      gameId: 7,
      turnNumber: 3,
      moves: [
        { id: "mcp-0", type: "MOVE_FORWARD" },
        { id: "mcp-1", type: "STAY" },
      ],
      cardTrashId: null,
    });
  });

  it("submit_moves plays any number of cards and/or trashes one other", async () => {
    await tool("robits_submit_moves").execute({
      gameId: 7, turnNumber: 4,
      moves: ["STAY", { type: "CARD_SIDESTEP_RIGHT", cardId: "card-1" }],
    });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      gameId: 7, turnNumber: 4,
      moves: [
        { id: "mcp-0", type: "STAY" },
        { id: "mcp-1", type: "CARD_SIDESTEP_RIGHT", cardId: "card-1" },
      ],
      cardTrashId: null,
    });
    fetchMock.mockClear();
    await tool("robits_submit_moves").execute({
      gameId: 7, turnNumber: 5, moves: ["STAY"], cardTrashId: "card-2",
    });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).cardTrashId).toBe("card-2");
    await tool("robits_submit_moves").execute({
      gameId: 7, turnNumber: 6,
      moves: [{ type: "CARD_SIDESTEP_RIGHT", cardId: "a" }, { type: "CARD_DOUBLE_FORWARD", cardId: "b" }],
      cardTrashId: "c",
    });
    await expect(tool("robits_submit_moves").execute({
      gameId: 7, turnNumber: 6, moves: ["CARD_SIDESTEP_RIGHT"],
    })).rejects.toThrow(/cardId/);
    await expect(tool("robits_submit_moves").execute({
      gameId: 7, turnNumber: 6,
      moves: [{ type: "CARD_SIDESTEP_RIGHT", cardId: "a" }], cardTrashId: "a",
    })).rejects.toThrow(/both played and trashed/);
    // Cards take a slot: 7 commands + a card is over the limit.
    await expect(tool("robits_submit_moves").execute({
      gameId: 7, turnNumber: 6,
      moves: [...Array(7).fill("STAY"), { type: "CARD_SIDESTEP_RIGHT", cardId: "a" }],
    })).rejects.toThrow(/register slot/);
  });

  it("search_users validates the query", async () => {
    await expect(tool("robits_search_users").execute({})).rejects.toThrow(/at least 2/);
    await expect(tool("robits_search_users").execute({ query: " x " })).rejects.toThrow(/at least 2/);
    await expect(tool("robits_search_users").execute({ query: 42 })).rejects.toThrow(/at least 2/);
    expect(fetchMock).not.toHaveBeenCalled();
    await tool("robits_search_users").execute({ query: " bo " });
    expect(fetchMock.mock.calls[0][0]).toBe("/.netlify/functions/search-users?q=bo");
  });

  it("auth tools never echo the password or a token", async () => {
    const created = await tool("robits_create_account").execute({
      username: "bot",
      email: "bot@example.com",
      password: "hunter2-secret",
    });
    const signedIn = await tool("robits_sign_in").execute({
      email: "bot@example.com",
      password: "hunter2-secret",
    });
    for (const result of [created, signedIn]) {
      const text = JSON.stringify(result);
      expect(text).not.toContain("hunter2-secret");
      expect(text).not.toContain("test-token");
      expect(text).not.toMatch(/password|token/i);
    }
  });

  it("sign_out is rate limited to 10 per minute", async () => {
    for (let i = 0; i < 10; i++) {
      await expect(tool("robits_sign_out").execute({})).resolves.toEqual({ signedOut: true });
    }
    await expect(tool("robits_sign_out").execute({})).rejects.toThrow(
      /Rate limit for robits_sign_out/
    );
  });
});
