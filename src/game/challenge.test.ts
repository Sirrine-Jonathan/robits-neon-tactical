import { describe, expect, it } from "vitest";
import {
  challengeAltText,
  challengeRecipientState,
  cloneArcadeBattle,
  normalizeChallengeSource,
  sanitizeFinishedBattle,
  snapshotFromBattle,
  type ChallengeRecordView,
} from "./challenge";
import { challengeCardSvg, injectChallengeMeta } from "./challengeCard";

const finishedBattle = (overrides: Record<string, any> = {}) => ({
  gridSize: 6,
  coinsToWin: 3,
  turnCount: 9,
  specialMoves: ["SHOOT", "MINE"],
  walls: [{ x: 2, y: 2 }],
  coins: [{ x: 1, y: 1 }],
  hazards: [
    { type: "SLICK", pos: { x: 3, y: 3 } },
    { type: "WARP", pos: { x: 0, y: 5 }, targetPos: { x: 5, y: 0 } },
  ],
  playerRobot: {
    id: "player-1", userId: "secret-user-id", name: "Challenger",
    position: { x: 0, y: 0 }, facing: 1, coins: 3, currentHp: 100,
    color: "cyan", avatarUrl: "https://example.invalid/a.png",
  },
  enemies: [
    {
      id: "bot-0", name: "SIGMA", position: { x: 5, y: 5 }, facing: 3,
      coins: 2, currentHp: 100, color: "fuchsia", botPersonality: "hunter",
    },
    {
      id: "bot-1", name: "OMEGA", position: { x: 5, y: 0 }, facing: 2,
      coins: 1, currentHp: 100, color: "orange", botPersonality: "defender",
    },
  ],
  ...overrides,
});

function challengeView(overrides: Partial<ChallengeRecordView> = {}): ChallengeRecordView {
  const sanitized = sanitizeFinishedBattle(finishedBattle());
  if ("error" in sanitized) throw new Error(sanitized.error);
  return {
    id: "AbC123xYz9Qq",
    kind: "arcade",
    source: "results",
    status: "open",
    expiresAt: new Date(Date.now() + 86400_000).toISOString(),
    createdAt: new Date().toISOString(),
    snapshot: snapshotFromBattle(sanitized.battle, {
      name: "Challenger",
      robotId: sanitized.battle.playerRobot.id,
    }),
    ...overrides,
  };
}

describe("sanitizeFinishedBattle", () => {
  it("accepts a finished arcade game and strips identity fields", () => {
    const result = sanitizeFinishedBattle(finishedBattle());
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.battle.playerRobot.coins).toBe(3);
    expect((result.battle.playerRobot as any).userId).toBeUndefined();
    expect((result.battle.playerRobot as any).avatarUrl).toBeUndefined();
    expect(result.battle.enemies.every((e) => e.isBot)).toBe(true);
    expect(result.battle.enemies[0].botPersonality).toBe("hunter");
  });

  it("rejects an unfinished game", () => {
    const result = sanitizeFinishedBattle(
      finishedBattle({
        playerRobot: { ...finishedBattle().playerRobot, coins: 1 },
      })
    );
    expect(result).toEqual({ error: "Challenge links are created from a finished game." });
  });

  it("clamps forged values and drops off-board pieces", () => {
    const result = sanitizeFinishedBattle(
      finishedBattle({
        coins: [{ x: 99, y: 99 }, { x: 1, y: 1 }],
        hazards: [{ type: "NOT_A_HAZARD", pos: { x: 1, y: 2 } }],
      })
    );
    if ("error" in result) throw new Error(result.error);
    expect(result.battle.coins).toEqual([{ x: 1, y: 1 }]);
    expect(result.battle.hazards).toEqual([]);
  });
});

describe("challengeRecipientState", () => {
  const unlocked = { authenticated: true, locked: false };
  const locked = { authenticated: true, locked: true };
  const loggedOut = { authenticated: false, locked: false };

  it("covers every recipient state", () => {
    expect(challengeRecipientState(null, unlocked)).toBe("not_found");
    expect(challengeRecipientState(challengeView(), unlocked)).toBe("ready_arcade");
    expect(challengeRecipientState(challengeView(), locked)).toBe("ready_arcade");
    expect(challengeRecipientState(challengeView(), loggedOut)).toBe("login_required");
    expect(
      challengeRecipientState(challengeView({ kind: "multiplayer", seatsOpen: 1 }), unlocked)
    ).toBe("ready_multiplayer");
    expect(
      challengeRecipientState(challengeView({ kind: "multiplayer", seatsOpen: 1 }), locked)
    ).toBe("unlock_required");
    expect(
      challengeRecipientState(challengeView({ kind: "multiplayer", seatsOpen: 1 }), loggedOut)
    ).toBe("login_required");
    expect(
      challengeRecipientState(
        challengeView({ expiresAt: new Date(Date.now() - 1000).toISOString() }),
        unlocked
      )
    ).toBe("expired");
    expect(
      challengeRecipientState(
        challengeView({ kind: "multiplayer", status: "accepted", seatsOpen: 0 }),
        unlocked
      )
    ).toBe("full");
    expect(
      challengeRecipientState(
        challengeView({ kind: "multiplayer", seatsOpen: 0, targetGameStatus: "waiting" }),
        unlocked
      )
    ).toBe("full");
    expect(
      challengeRecipientState(
        challengeView({ kind: "multiplayer", targetGameStatus: "active" }),
        unlocked
      )
    ).toBe("started");
    expect(
      challengeRecipientState(challengeView({ acceptedByYou: true }), unlocked)
    ).toBe("accepted_by_you");
    expect(challengeRecipientState(challengeView({ isYours: true }), unlocked)).toBe(
      "own_challenge"
    );
  });

  it("arcade challenges stay open after an accept", () => {
    expect(
      challengeRecipientState(challengeView({ status: "accepted" }), locked)
    ).toBe("ready_arcade");
  });
});

describe("cloneArcadeBattle", () => {
  it("clones setup, hazards, specials, and bot personalities with scores reset", () => {
    const view = challengeView();
    const clone = cloneArcadeBattle(view.snapshot, { id: "player-me", name: "Me" });
    expect(clone.gridSize).toBe(6);
    expect(clone.coinsToWin).toBe(3);
    expect(clone.walls).toEqual(view.snapshot.battle.walls);
    expect(clone.hazards.map((h) => h.type)).toEqual(["SLICK", "WARP"]);
    expect(clone.specialMoves).toEqual(["LASER"]);
    expect(clone.enabledCards).toEqual(expect.arrayContaining(["CARD_SHOOT", "CARD_MINE", "CARD_BACKWARD"]));
    expect(clone.enemies.map((e) => e.botPersonality)).toEqual(["hunter", "defender"]);
    expect(clone.enemies.every((e) => e.isBot && e.coins === 0)).toBe(true);
    expect(clone.playerRobot).toMatchObject({ name: "Me", coins: 0 });
    expect(clone.turnCount).toBe(1);
    // Coin top-up keeps the clone winnable.
    expect(clone.coins.length).toBeGreaterThanOrEqual(clone.coinsToWin);
  });
});

describe("share card and metadata", () => {
  it("renders the final board, standings, and alt text into the SVG", () => {
    const view = challengeView();
    const svg = challengeCardSvg(view);
    expect(svg).toContain('width="1200" height="630"');
    expect(svg).toContain("BEAT 3 COINS");
    expect(svg).toContain("SIGMA (bot)");
    expect(svg).toContain("SLICK");
    expect(svg).toContain(challengeAltText(view).replaceAll("&", "&amp;"));
  });

  it("injects OG/Twitter tags and drops the generic shell tags", () => {
    const view = challengeView();
    const shell = `<html><head><title>Robits</title><meta name="description" content="generic"><meta property="og:title" content="generic"><meta name="twitter:title" content="generic"></head><body></body></html>`;
    const html = injectChallengeMeta(shell, view, "https://robits.fun");
    expect(html).toContain("https://robits.fun/challenge/AbC123xYz9Qq");
    expect(html).toContain("https://robits.fun/challenge/AbC123xYz9Qq/card.svg");
    expect(html).toContain('property="og:image:alt"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).not.toContain("generic");
  });

  it("normalizes source tags to the allowlist", () => {
    expect(normalizeChallengeSource("instagram")).toBe("instagram");
    expect(normalizeChallengeSource("someone@example.com")).toBe("direct");
    expect(normalizeChallengeSource(undefined)).toBe("direct");
  });
});
