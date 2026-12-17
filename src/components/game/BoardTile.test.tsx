import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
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
    const { container } = render(<BoardTile {...defaultProps} isCoin={true} />);
    expect(container.querySelector(".text-yellow-400.hazard-anim-coin")).toBeTruthy();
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
    expect(container.querySelector(".text-emerald-400")).toBeTruthy();
    expect(container.querySelector(".animate-conveyor-scroll")).toBeTruthy();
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
  });
});
