import { describe, it, expect, vi } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import { BoardTile } from "./BoardTile";
import React from "react";
import { Team, Direction } from "../../types";

describe("BoardTile", () => {
  const mockPlayerRobot = {
    id: "p1",
    name: "Alpha",
    team: Team.PLAYER,
    position: { x: 0, y: 0 },
    facing: Direction.NORTH,
    coins: 0,
    currentHp: 100,
    maxHp: 100,
    skipCommandFlag: false,
    color: "blue",
  };

  const defaultProps = {
    pos: { x: 0, y: 0 },
    isPlayer: false,
    playerRobot: mockPlayerRobot,
    isWall: false,
    isCoin: false,
    hazardsOnTile: [],
    turnCount: 0,
    robotVisualDegrees: {},
    coinEffects: [],
    activeTile: null,
    onTileClick: vi.fn(),
  };

  it("renders an empty tile", () => {
    const { container } = render(<BoardTile {...defaultProps} />);
    expect(container.firstChild).toBeTruthy();
  });

  it("renders a wall without animation", () => {
    const { container } = render(<BoardTile {...defaultProps} isWall={true} />);
    // BrickWall icon from lucide-react; walls stay unanimated.
    const svg = container.querySelector("svg");
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute("class") ?? "").not.toContain("anim");
    expect(svg?.getAttribute("class") ?? "").not.toContain("animate");
  });

  it("renders a coin", () => {
    const { container, getByTestId } = render(<BoardTile {...defaultProps} isCoin={true} />);
    expect(container.querySelector(".hazard-anim-coin")).toBeTruthy();
    // K2: one rotating coin with a shadow, not a pair.
    expect(container.querySelector(".hazard-anim-coin-spin")).toBeTruthy();
    expect(getByTestId("coin-shadow")).toBeTruthy();
    expect(getByTestId("tile-coin").className).toContain("-translate-x-1/2");
    expect(getByTestId("tile-coin").className).toContain("-translate-y-1/2");
  });

  it("centers coins inside a spawner circle, smaller than the ring", () => {
    const { getByTestId } = render(
      <BoardTile
        {...defaultProps}
        isCoin={true}
        hazardsOnTile={[{ type: "COIN_SPAWNER", pos: { x: 0, y: 0 }, interval: 5, nextSpawnTurn: 3 } as any]}
      />
    );
    const coin = getByTestId("tile-coin");
    expect(coin.className).toContain("left-1/2");
    expect(coin.className).toContain("top-1/2");
    expect(coin.className).toContain("h-[42%]");
    // On a spawner the coin is centered and motionless.
    expect(getByTestId("coin-icon").dataset.still).toBe("true");
  });

  it("renders hazards with the shared hazard icon", () => {
    const { container } = render(
      <BoardTile
        {...defaultProps}
        hazardsOnTile={[
          { type: "CONVEYOR", dir: Direction.NORTH, pos: { x: 0, y: 0 } },
        ]}
      />
    );
    expect(container.querySelector('[data-testid="conveyor-belt"]')).toBeTruthy();
    expect(container.querySelector(".conveyor-panels-scroll")).toBeNull();
  });

  it("shows warp pair border distinction, no corner letter/symbol", () => {
    const warps = [
      { type: "WARP", pos: { x: 0, y: 0 }, targetPos: { x: 3, y: 3 } },
      { type: "WARP", pos: { x: 3, y: 3 }, targetPos: { x: 0, y: 0 } },
      { type: "WARP", pos: { x: 1, y: 0 }, targetPos: { x: 4, y: 3 } },
      { type: "WARP", pos: { x: 4, y: 3 }, targetPos: { x: 1, y: 0 } },
    ] as any[];
    const { getByTestId, queryByTestId } = render(
      <BoardTile {...defaultProps} hazardsOnTile={[warps[0]]} allHazards={warps} />
    );
    const border = getByTestId("warp-pair-border");
    expect(border.getAttribute("data-warp-border-style")).toBeTruthy();
    expect(border.className).toContain("inset-[3%]");
    expect(queryByTestId("warp-pair-label")).toBeNull();
  });

  it("renders the player robot", () => {
    const { getByTestId } = render(
      <BoardTile {...defaultProps} isPlayer={true} />
    );
    expect(getByTestId("robot-p1")).toBeTruthy();
    expect(getByTestId("robot-p1").textContent).not.toContain("α");
  });

  it("renders an enemy robot", () => {
    const enemyRobot = {
      ...mockPlayerRobot,
      id: "e1",
      name: "Omega",
      team: Team.ENEMY,
      color: "red",
    };
    const { getByTestId } = render(
      <BoardTile {...defaultProps} enemyRobot={enemyRobot} />
    );
    expect(getByTestId("robot-e1")).toBeTruthy();
    expect(getByTestId("robot-e1").textContent).not.toContain("Ω");
  });

  it("triggers onTileClick when clicked", () => {
    const onTileClick = vi.fn();
    const { container } = render(
      <BoardTile {...defaultProps} onTileClick={onTileClick} />
    );
    fireEvent.click(container.firstChild!);
    expect(onTileClick).toHaveBeenCalledWith({ x: 0, y: 0 });
  });

  it("shows tooltip when active", () => {
    const { getByText } = render(
      <BoardTile
        {...defaultProps}
        activeTile={{ x: 0, y: 0 }}
        isWall={true}
      />
    );
    expect(getByText(/WALL/)).toBeTruthy();
    // Callout is a viewport-clamped portal anchored to the tile,
    // with an arrow pointing back at it.
    const callout = document.querySelector('[data-testid="tile-callout"]') as HTMLElement;
    expect(callout).toBeTruthy();
    expect(callout.className).toContain("fixed");
    expect(parseFloat(callout.style.left)).toBeGreaterThanOrEqual(8);
    expect(parseFloat(callout.style.left) + parseFloat(callout.style.width)).toBeLessThanOrEqual(window.innerWidth - 8);
    expect(document.querySelector('[data-testid="tile-callout-arrow"]')).toBeTruthy();
    expect(callout.style.overflow).toBe("visible");
    expect(callout.style.width).toBe("240px");
    expect(callout.style.fontSize).toBe("14px");
  });

  it("shows a BOT nameplate on the board for bot enemies", () => {
    const enemyRobot = { ...mockPlayerRobot, id: "bot-1", name: "SIGMA", team: Team.ENEMY, color: "red", isBot: true };
    const { getByTestId } = render(<BoardTile {...defaultProps} enemyRobot={enemyRobot} />);
    const plate = getByTestId("bot-nameplate-bot-1");
    expect(plate.textContent).toContain("SIGMA");
    expect(plate.textContent).toContain("BOT");
    expect(plate.getAttribute("aria-hidden")).toBe("true"); // tile aria-label carries "bot player"
  });

  it("portal tile callout labels bots and carries no profile link", () => {
    const enemyRobot = { ...mockPlayerRobot, id: "bot-1", name: "SIGMA", team: Team.ENEMY, color: "red", isBot: true };
    render(<BoardTile {...defaultProps} enemyRobot={enemyRobot} activeTile={{ x: 0, y: 0 }} portalMode />);
    expect(screen.queryByRole("link", { name: /profile/i })).toBeNull();
    expect(document.querySelector('[data-testid="tile-callout"]')?.textContent).toContain("BOT");
  });
});
