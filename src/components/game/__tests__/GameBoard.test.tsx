import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import GameBoard, { DEFAULT_BOARD_SCALE } from "../GameBoard";
import React from "react";
import { Team, Direction } from "../../../types";

describe("GameBoard", () => {
  it("uses a zoomed-out default scale for the board and reset control", () => {
    expect(DEFAULT_BOARD_SCALE).toBe(0.9);
  });

  beforeEach(() => {
    global.ResizeObserver = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    };
  });
  const mockBattle = {
    turnCount: 1,
    playerRobot: {
      id: "p1",
      name: "Alpha",
      team: Team.PLAYER,
      position: { x: 0, y: 0 },
      facing: Direction.NORTH,
      coins: 0,
      color: "blue",
    },
    enemies: [],
    walls: [],
    coins: [],
    hazards: [],
    phase: "PROGRAMMING",
    turn: Team.PLAYER,
  };

  const defaultProps = {
    battle: mockBattle as any,
    robotVisualDegrees: {},
    coinEffects: [],
    activeTile: null,
    onTileClick: vi.fn(),
    isReplaying: false,
    isAlwaysSkip: false,
    isSkipping: false,
    setIsAlwaysSkip: vi.fn(),
    setIsSkipping: vi.fn(),
    onQuit: vi.fn(),
    setShowQuitConfirm: vi.fn(),
    setShowMobileIntel: vi.fn(),
  };

  it("renders the game board grid", () => {
    const { container } = render(<GameBoard {...defaultProps} />);
    // Grid size is 12x12, so 144 BoardTile components
    const tiles = container.querySelectorAll(".aspect-square.rounded-sm");
    expect(tiles.length).toBe(144);
  });

  it("keeps the board and zoom controls available while replaying", () => {
    const { container } = render(<GameBoard {...defaultProps} isReplaying={true} />);
    expect(container.querySelectorAll(".aspect-square.rounded-sm")).toHaveLength(144);
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeTruthy();
  });

  it("shows win screen when game is over", () => {
    const gameOverBattle = {
      ...mockBattle,
      playerRobot: { ...mockBattle.playerRobot, coins: 10 },
    };
    const { getByText } = render(
      <GameBoard {...defaultProps} battle={gameOverBattle as any} />
    );
    expect(getByText(/ALPHA WINS!/i)).toBeTruthy();
  });

  it("offers replay and exit options after an arcade win", () => {
    const onReset = vi.fn();
    const onQuit = vi.fn();
    const gameOverBattle = {
      ...mockBattle,
      playerRobot: { ...mockBattle.playerRobot, coins: 10 },
    };
    render(
      <GameBoard
        {...defaultProps}
        battle={gameOverBattle as any}
        onReset={onReset}
        onQuit={onQuit}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "PLAY AGAIN" }));
    fireEvent.click(screen.getByRole("button", { name: "EXIT TO MENU" }));

    expect(onReset).toHaveBeenCalledOnce();
    expect(onQuit).toHaveBeenCalledOnce();
  });

  it("opens mobile hazard intel from the board toolbar", () => {
    const setShowMobileIntel = vi.fn();
    render(
      <GameBoard {...defaultProps} setShowMobileIntel={setShowMobileIntel} />
    );

    fireEvent.click(screen.getByRole("button", { name: "Hazard Intel" }));

    expect(setShowMobileIntel).toHaveBeenCalledWith(true);
  });
});
