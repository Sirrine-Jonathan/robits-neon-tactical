import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import GameBoard, { DEFAULT_BOARD_SCALE, wholeBoardScale } from "../GameBoard";
import React from "react";
import { Team, Direction } from "../../../types";

describe("GameBoard", () => {
  it("uses a zoomed-out default scale for the board and reset control", () => {
    expect(DEFAULT_BOARD_SCALE).toBe(0.9);
  });

  it("whole-board scale uses maximum space without clipping the bottom", () => {
    // Height constrained: bottom lands exactly one margin above
    // the available-space bottom, even when that scale exceeds
    // the old 0.9 cap.
    const scale = wholeBoardScale(1200, 800, 48, 700, 700);
    expect(scale).toBeGreaterThan(DEFAULT_BOARD_SCALE);
    expect(48 + 700 * scale).toBeCloseTo(800 - 8);
    // Width constrained on a narrow desktop.
    const narrow = wholeBoardScale(640, 1000, 48, 700, 700);
    expect(700 * narrow).toBeCloseTo(640 - 16);
    // Small boards can scale up to fill the space too.
    expect(wholeBoardScale(900, 900, 48, 400, 400)).toBeGreaterThan(2);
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
    setShowMobileIntel: vi.fn(),
  };

  it("renders the game board grid", () => {
    const { container } = render(<GameBoard {...defaultProps} />);
    // Grid size is 12x12, so 144 BoardTile components
    const tiles = container.querySelectorAll(".aspect-square.rounded-sm");
    expect(tiles.length).toBe(144);
  });

  it("renders the board while replaying", () => {
    // Replay controls (Auto-Skip, Replay Active) live in the BattleArena
    // sidebar, not GameBoard; the board itself just keeps rendering.
    const { container } = render(<GameBoard {...defaultProps} isReplaying={true} />);
    const tiles = container.querySelectorAll(".aspect-square.rounded-sm");
    expect(tiles.length).toBe(144);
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

  it("toggles desktop toolbar orientation and offers a drag handle", () => {
    render(<GameBoard {...defaultProps} />);
    expect(screen.getByTestId("board-toolbar").dataset.orientation).toBe("horizontal");
    expect(screen.getByRole("button", { name: "Drag toolbar" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Make toolbar vertical" }));
    expect(screen.getByTestId("board-toolbar").dataset.orientation).toBe("vertical");
    fireEvent.click(screen.getByRole("button", { name: "Make toolbar horizontal" }));
    expect(screen.getByTestId("board-toolbar").dataset.orientation).toBe("horizontal");
  });

  it("keeps grab handle at the far end with toggle beside it", () => {
    render(<GameBoard {...defaultProps} />);
    const labels = () =>
      [...screen.getByTestId("board-toolbar").querySelectorAll("button")].map(
        (b) => b.getAttribute("aria-label")
      );
    // Horizontal: grab far right, toggle just left of it, hr before both.
    expect(labels().slice(-2)).toEqual(["Make toolbar vertical", "Drag toolbar"]);
    expect(screen.getByTestId("board-toolbar").querySelector("hr")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Make toolbar vertical" }));
    // Vertical: grab at top, toggle just below it.
    expect(labels().slice(0, 2)).toEqual(["Drag toolbar", "Make toolbar horizontal"]);
  });

  it("opens mobile intel from the board toolbar", () => {
    const setShowMobileIntel = vi.fn();
    render(
      <GameBoard {...defaultProps} setShowMobileIntel={setShowMobileIntel} />
    );

    fireEvent.click(screen.getByRole("button", { name: "Intel" }));

    expect(setShowMobileIntel).toHaveBeenCalledWith(true);
  });
});
