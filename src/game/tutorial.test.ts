import { describe, it, expect } from "vitest";
import { executeTurn } from "./rules";
import { fillCommandQueue } from "./utils";
import {
  createTutorialBattle,
  createTutorialBattleForStep,
  TUTORIAL_BOT_ID,
  TUTORIAL_BOT_PROGRAMS,
  TUTORIAL_COINS_TO_WIN,
  TUTORIAL_GRID_SIZE,
  TUTORIAL_INSPECT_TILE,
  TUTORIAL_PLAYER_PROGRAMS,
} from "./tutorial";

const program = (types: string[]) =>
  fillCommandQueue(types.map((type, i) => ({
    id: `cmd-${i}`,
    type: type as never,
    cardId: type === "CARD_DOUBLE_FORWARD" ? "tutorial-card-double-forward" : undefined,
  })));

describe("tutorial game", () => {
  it("is a small deterministic board: 6x6, one bot, 3 coins to win, player top-left", () => {
    const a = createTutorialBattle("YOU", "player-1");
    const b = createTutorialBattle("YOU", "player-1");
    expect(a).toEqual(b);
    expect(a.gridSize).toBe(TUTORIAL_GRID_SIZE);
    expect(a.coinsToWin).toBe(TUTORIAL_COINS_TO_WIN);
    expect(a.enemies).toHaveLength(1);
    expect(a.coins).toHaveLength(5);
    expect(a.hazards.length).toBeGreaterThan(0);
    expect(a.playerRobot.position).toEqual({ x: 0, y: 0 });
    expect(a.cardHandSize).toBe(3);
    expect(a.playerRobot.cardHand?.map((c) => c.type)).toEqual([
      "CARD_DOUBLE_FORWARD", "CARD_SIDESTEP_LEFT", "CARD_U_TURN",
    ]);
    expect(a.enemies[0].cardHand).toHaveLength(3);
    // The inspect tile is the conveyor one MOVE east of the start,
    // carrying the player onto the coin beyond it.
    const conveyor = a.hazards.find((h) => h.type === "CONVEYOR");
    expect(conveyor?.pos).toEqual(TUTORIAL_INSPECT_TILE);
    expect(a.coins).toContainEqual({ x: 2, y: 0 });
  });

  it("following the tutorial wins in two turns, bot ends one coin short", () => {
    let battle = createTutorialBattle("YOU", "player-1");
    // Both player programs lock with empty slots (Stay fills).
    expect(TUTORIAL_PLAYER_PROGRAMS[1].length).toBeLessThan(7);
    expect(TUTORIAL_PLAYER_PROGRAMS[2].length).toBeLessThan(7);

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
    expect(battle.playerRobot.position).toEqual({ x: 4, y: 1 });
    expect(battle.enemies[0].coins).toBe(2);
    expect(battle.enemies[0].position).toEqual({ x: 1, y: 3 });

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
    expect(battle.playerRobot.position).toEqual({ x: 4, y: 3 });
    // The bot is close but just short of winning.
    expect(battle.enemies[0].coins).toBe(TUTORIAL_COINS_TO_WIN - 1);
  });
});

describe("stateless tutorial entry", () => {
  it("derives the battle from the step alone, never a saved win", () => {
    const step2 = createTutorialBattleForStep(2, "YOU", "player-1");
    expect(step2.turnCount).toBe(1);
    expect(step2.playerRobot.coins).toBe(0);
    expect(step2.playerRobot.position).toEqual({ x: 0, y: 0 });
    const step18 = createTutorialBattleForStep(18, "YOU", "player-1");
    expect(step18.turnCount).toBe(2);
    expect(step18.playerRobot.coins).toBe(2);
    expect(step18.playerRobot.position).toEqual({ x: 4, y: 1 });
    // Every tutorial coin sits on a spawner.
    const battle = createTutorialBattle("YOU", "player-1");
    const spawners = battle.hazards.filter((h) => h.type === "COIN_SPAWNER");
    for (const coin of battle.coins) {
      expect(spawners.some((h) => h.pos.x === coin.x && h.pos.y === coin.y)).toBe(true);
    }
  });
});
