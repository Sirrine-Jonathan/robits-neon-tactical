import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ScoreDisplay from "../ScoreDisplay";
import { Team, Direction } from "../../types";

const playerRobot = {
  id: "player",
  name: "Player",
  team: Team.PLAYER,
  position: { x: 0, y: 0 },
  facing: Direction.SOUTH,
  coins: 3,
  currentHp: 100,
  maxHp: 100,
  color: "cyan",
  skipCommandFlag: false,
};

describe("ScoreDisplay", () => {
  it("shows collected coins over the win target for all robots", () => {
    render(
      <ScoreDisplay
        battle={{
          playerRobot,
          enemies: [{ ...playerRobot, id: "enemy", name: "Enemy", coins: 6 }],
          coinsToWin: 7,
          phase: "PROGRAMMING",
        } as any}
      />
    );

    expect(screen.getByText("3/7")).toBeTruthy();
    expect(screen.getByText("6/7")).toBeTruthy();
    // Coin icon follows the count.
    expect(screen.getByText("3/7").nextElementSibling?.tagName.toLowerCase()).toBe("svg");
  });

  it("fills each row with equal-share player cards, ship beside name", () => {
    render(
      <ScoreDisplay
        battle={{
          playerRobot,
          enemies: [{ ...playerRobot, id: "enemy", name: "Enemy", coins: 6 }],
          coinsToWin: 7,
          phase: "PROGRAMMING",
        } as any}
      />
    );

    const playerCard = screen.getByText("Player").parentElement?.parentElement?.parentElement?.parentElement;
    const enemyCard = screen.getByText("Enemy").parentElement?.parentElement?.parentElement?.parentElement;
    const container = playerCard?.parentElement;
    expect(container?.parentElement?.className).toContain("w-full");

    expect(container?.className).toContain("w-full");
    expect(container?.className).toContain("items-stretch");
    expect(container?.className).toContain("justify-center");
    for (const card of [playerCard, enemyCard]) {
      expect(card?.className).toContain("items-center");
      expect(card?.className).toContain("justify-center");
      expect(card?.className).toContain("basis-[calc((100%-0.25rem)/3)]");
      expect(card?.className).not.toContain("lg:max-w-44");
    }
  });

  it("balances five mobile players into rows of at most three", () => {
    render(
      <ScoreDisplay
        battle={{
          playerRobot,
          enemies: [2, 3, 4, 5].map((n) => ({
            ...playerRobot,
            id: `enemy-${n}`,
            name: `Enemy${n}`,
            coins: n,
          })),
          coinsToWin: 7,
          phase: "PROGRAMMING",
        } as any}
      />
    );

    const cardOf = (name: string) =>
      screen.getByText(name).parentElement?.parentElement?.parentElement?.parentElement;
    const topRow = cardOf("Player")?.parentElement;
    const bottomRow = cardOf("Enemy4")?.parentElement;

    expect(topRow).not.toBe(bottomRow);
    expect(topRow?.children).toHaveLength(3);
    expect(bottomRow?.children).toHaveLength(2);
    expect(topRow?.parentElement?.children).toHaveLength(2);
    for (const row of Array.from(topRow?.parentElement?.children || [])) {
      expect(row?.className).toContain("w-full");
      expect(row?.className).toContain("items-stretch");
      expect(row?.className).toContain("justify-center");
    }
  });

  it("stacks one player card per row in the sidebar variant, with lock status", () => {
    render(
      <ScoreDisplay
        variant="stacked"
        battle={{
          playerRobot,
          enemies: [{ ...playerRobot, id: "enemy", name: "Enemy", coins: 6 }],
          coinsToWin: 7,
          phase: "PROGRAMMING",
        } as any}
        playerLockStatus={[{ playerId: "enemy", lockedAt: new Date().toISOString() }]}
      />
    );
    const stacked = screen.getByTestId("score-display-stacked");
    expect(stacked.children).toHaveLength(2);
    for (const row of Array.from(stacked.children)) {
      expect(row.children).toHaveLength(1);
    }
    expect(screen.getByText("3/7")).toBeTruthy();
    expect(screen.getByText("6/7")).toBeTruthy();
    expect(screen.getByText("Locked")).toBeTruthy();
  });
});
