import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { BoardTile } from "./BoardTile";
import ScoreDisplay from "../ScoreDisplay";
import { ROBOT_COLORS } from "../../../constants";
import { BattleState, Direction, RobotState, Team } from "../../types";

afterEach(cleanup);
const robot = (overrides: Partial<RobotState> = {}): RobotState => ({
  id: "7", name: "SIGMA", team: Team.PLAYER, position: { x: 1, y: 1 },
  facing: Direction.EAST, coins: 0, currentHp: 3, maxHp: 3,
  color: "cyan", skipCommandFlag: false, ...overrides,
});
const tile = (value: RobotState, side: "self" | "enemy") => (
  <BoardTile pos={{ x: 1, y: 1 }} isPlayer={side === "self"}
    playerRobot={side === "self" ? value : robot({ id: "other" })}
    enemyRobot={side === "enemy" ? value : undefined}
    isWall={false} isCoin={false} hazardsOnTile={[]} turnCount={1}
    robotVisualDegrees={{}} coinEffects={[]} activeTile={null} onTileClick={() => {}} />
);
const shapePath = (root: HTMLElement): string => {
  const shaped = Array.from(root.querySelectorAll<HTMLElement>("[style]"))
    .find((element) => Boolean(element.style.clipPath));
  expect(shaped, "robot must render a visible chassis shape").toBeTruthy();
  return shaped!.style.clipPath;
};

describe("saved robot appearance on actual board tiles", () => {
  for (const side of ["self", "enemy"] as const) {
    it(`renders the saved symbol over the Greek-name fallback for ${side}`, () => {
      render(tile(robot({ symbol: "⚡", shape: "shield" }), side));
      const rendered = screen.getByTestId("robot-7");
      expect(rendered.textContent).toContain("⚡");
      expect(rendered.textContent).not.toContain("Σ");
      expect(screen.getByTestId("pos-robot-7").getAttribute("data-position")).toBe("[1,1]");
    });
    it(`renders distinct saved chassis choices for ${side}`, () => {
      const view = render(tile(robot({ shape: "shield" }), side));
      const shield = shapePath(screen.getByTestId("robot-7"));
      view.rerender(tile(robot({ shape: "tank" }), side));
      const tank = shapePath(screen.getByTestId("robot-7"));
      expect(shield).not.toBe(tank);
    });
  }
  it("retains default appearance and Greek fallback for legacy robots without preferences", () => {
    const view = render(tile(robot(), "self"));
    const legacy = shapePath(screen.getByTestId("robot-7"));
    expect(screen.getByTestId("robot-7").textContent).toContain("Σ");
    view.rerender(tile(robot({ shape: "default", symbol: "default" }), "self"));
    expect(shapePath(screen.getByTestId("robot-7"))).toBe(legacy);
    expect(screen.getByTestId("robot-7").textContent).toContain("Σ");
  });
});


describe("appearance consistency across display surfaces", () => {
  it("shows saved symbols for both scoreboard participants", () => {
    const battle: BattleState = {
      gridSize: 10, coinsToWin: 10, turn: Team.PLAYER, phase: "PROGRAMMING",
      isThinking: false, turnCount: 1, walls: [], coins: [], hazards: [],
      playerRobot: robot({ symbol: "⚡" }),
      enemies: [robot({ id: "12", name: "OMEGA", team: Team.ENEMY, symbol: "◆" })],
    };
    const view = render(<ScoreDisplay battle={battle} />);
    expect(view.container.textContent).toContain("⚡");
    expect(view.container.textContent).toContain("◆");
    expect(view.container.textContent).not.toContain("Σ");
    expect(view.container.textContent).not.toContain("Ω");
  });
  it.each([["Unknown", "U"], ["Sigmaplayer", "S"], ["", "?"]])("keeps default name semantics for %j", (name, symbol) => {
    render(tile(robot({ name, symbol: "default" }), "self"));
    expect(screen.getByTestId("robot-7").textContent).toBe(symbol);
  });
});


describe("offered saved color fidelity", () => {
  it.each(ROBOT_COLORS)("renders the offered $name hex on actual board chassis", ({ name, hex }) => {
    render(tile(robot({ color: name }), "self"));
    const rendered = screen.getByTestId("robot-7");
    const chassis = Array.from(rendered.querySelectorAll<HTMLElement>("[style]"))
      .find((element) => Boolean(element.style.clipPath));
    const expected = document.createElement("div");
    expected.style.backgroundColor = hex;
    expect(chassis!.style.backgroundColor).toBe(expected.style.backgroundColor);
  });
});
