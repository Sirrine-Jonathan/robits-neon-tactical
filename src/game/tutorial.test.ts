import { describe, it, expect } from "vitest";
import { executeTurn } from "./rules";
import {
  createTutorialBattle,
  TUTORIAL_BOT_ID,
  TUTORIAL_BOT_PROGRAMS,
  TUTORIAL_COINS_TO_WIN,
  TUTORIAL_GRID_SIZE,
  TUTORIAL_PLAYER_PROGRAMS,
} from "./tutorial";

const program = (types: string[]) =>
  types.map((type, i) => ({ id: `cmd-${i}`, type: type as never }));

describe("tutorial game", () => {
  it("is a small deterministic board: 6x6, one bot, 3 coins to win", () => {
    const a = createTutorialBattle("YOU", "player-1");
    const b = createTutorialBattle("YOU", "player-1");
    expect(a).toEqual(b);
    expect(a.gridSize).toBe(TUTORIAL_GRID_SIZE);
    expect(a.coinsToWin).toBe(TUTORIAL_COINS_TO_WIN);
    expect(a.enemies).toHaveLength(1);
    expect(a.coins).toHaveLength(5);
    expect(a.hazards.length).toBeGreaterThan(0);
  });

  it("following the tutorial wins in two turns, bot ends one coin short", () => {
    let battle = createTutorialBattle("YOU", "player-1");

    const turn1 = executeTurn(
      battle,
      {
        "player-1": program(TUTORIAL_PLAYER_PROGRAMS[1]),
        [TUTORIAL_BOT_ID]: program(TUTORIAL_BOT_PROGRAMS[1]),
      },
      false,
      "INTERLEAVED"
    );
    battle = turn1.finalState;
    expect(battle.playerRobot.coins).toBe(2);
    expect(battle.playerRobot.position).toEqual({ x: 3, y: 3 });
    expect(battle.enemies[0].coins).toBe(2);
    expect(battle.enemies[0].position).toEqual({ x: 2, y: 2 });

    const turn2 = executeTurn(
      battle,
      {
        "player-1": program(TUTORIAL_PLAYER_PROGRAMS[2]),
        [TUTORIAL_BOT_ID]: program(TUTORIAL_BOT_PROGRAMS[2]),
      },
      false,
      "INTERLEAVED"
    );
    battle = turn2.finalState;
    expect(battle.playerRobot.coins).toBe(TUTORIAL_COINS_TO_WIN);
    expect(battle.playerRobot.position).toEqual({ x: 3, y: 1 });
    // The bot is close but just short of winning.
    expect(battle.enemies[0].coins).toBe(TUTORIAL_COINS_TO_WIN - 1);
  });
});
