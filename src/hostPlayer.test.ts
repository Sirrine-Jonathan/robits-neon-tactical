import { describe, expect, it } from "vitest";
import { deriveHost, withHostFlags } from "../netlify/functions/utils/hostPlayer";

describe("lobby host derivation", () => {
  it("human PLAYER_1 hosts even when a bot sorts first by coins", () => {
    // Coin-sorted lobby order: DELTA leads, creator is second.
    const players = withHostFlags([
      { username: "DELTA", isBot: true, team: "PLAYER_4", coins: 3 },
      { username: "robits_test_1221c", isBot: false, team: "PLAYER_1", coins: 1 },
      { username: "SIGMA", isBot: true, team: "PLAYER_2", coins: 0 },
    ]);
    expect(players.map((p) => p.isHost)).toEqual([false, true, false]);
    expect(deriveHost(players)).toEqual({
      hostName: "robits_test_1221c",
      hostIsBot: false,
    });
  });

  it("genuine bot host is PLAYER_1 and flagged bot", () => {
    const players = withHostFlags([
      { username: "Human", isBot: false, team: "PLAYER_2", coins: 5 },
      { username: "DELTA", isBot: true, team: "PLAYER_1", coins: 0 },
    ]);
    expect(deriveHost(players)).toEqual({ hostName: "DELTA", hostIsBot: true });
  });

  it("no PLAYER_1 seat means no host, never first-player fallback", () => {
    const players = withHostFlags([
      { username: "DELTA", isBot: true, team: "PLAYER_2" },
    ]);
    expect(deriveHost(players)).toEqual({ hostName: undefined, hostIsBot: false });
  });
});
