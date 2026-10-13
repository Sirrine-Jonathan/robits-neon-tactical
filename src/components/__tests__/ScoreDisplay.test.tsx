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
  });
});
