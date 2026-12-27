import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import GameBoard, { BOARD_OFFSCREEN_RECENTER_DELAY_MS, DEFAULT_BOARD_SCALE, isBoardFullyOffscreen, wholeBoardScale } from "../GameBoard";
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

  it("hides system shocks during turn-1 programming, shows them later", () => {
    const hazards = [{ type: "SHOCK", pos: { x: 2, y: 2 } }];
    const { rerender } = render(
      <GameBoard {...defaultProps} battle={{ ...mockBattle, gridSize: 4, hazards } as any} />
    );
    expect(screen.queryByLabelText(/hazard lightning/)).toBeNull();
    // Execution (rerolled lightning) and turn 2 show shocks.
    rerender(<GameBoard {...defaultProps} battle={{ ...mockBattle, gridSize: 4, hazards, phase: "EXECUTION" } as any} />);
    expect(screen.getByLabelText(/hazard lightning/)).toBeTruthy();
    rerender(<GameBoard {...defaultProps} battle={{ ...mockBattle, gridSize: 4, hazards, turnCount: 2 } as any} />);
    expect(screen.getByLabelText(/hazard lightning/)).toBeTruthy();
    // Still hidden while waiting for others to lock turn 1.
    rerender(<GameBoard {...defaultProps} battle={{ ...mockBattle, gridSize: 4, hazards, phase: "WAITING" } as any} />);
    expect(screen.queryByLabelText(/hazard lightning/)).toBeNull();
    // Deterministic tutorial/test boards keep their true shock tile.
    rerender(<GameBoard {...defaultProps} battle={{ ...mockBattle, gridSize: 4, hazards, lightningReroll: false } as any} />);
    expect(screen.getByLabelText(/hazard lightning/)).toBeTruthy();
  });

  it("detects a board panned fully off-screen in every direction", () => {
    const viewport = { left: 0, right: 390, top: 0, bottom: 844, width: 390, height: 844 };
    const board = { left: 0, right: 390, top: 100, bottom: 490, width: 390, height: 390 };
    expect(BOARD_OFFSCREEN_RECENTER_DELAY_MS).toBe(5000);
    expect(isBoardFullyOffscreen(board, viewport)).toBe(false);
    expect(isBoardFullyOffscreen({ ...board, left: -389, right: 1 }, viewport)).toBe(false);
    expect(isBoardFullyOffscreen({ ...board, left: -390, right: 0 }, viewport)).toBe(true);
    expect(isBoardFullyOffscreen({ ...board, left: 390, right: 780 }, viewport)).toBe(true);
    expect(isBoardFullyOffscreen({ ...board, top: -390, bottom: 0 }, viewport)).toBe(true);
    expect(isBoardFullyOffscreen({ ...board, top: 844, bottom: 1234 }, viewport)).toBe(true);
  });

  it("shows centered recenter after the delay and hides it when panned back", () => {
    vi.useFakeTimers();
    let boardRect = { left: 400, right: 790, top: 100, bottom: 490, width: 390, height: 390, x: 400, y: 100, toJSON: () => ({}) };
    const viewportRect = { left: 0, right: 390, top: 0, bottom: 844, width: 390, height: 844, x: 0, y: 0, toJSON: () => ({}) };
    const original = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.dataset?.testid === "game-grid") return boardRect as DOMRect;
      if (this.dataset?.testid === "play-area") return viewportRect as DOMRect;
      return original.call(this);
    };
    try {
      render(<GameBoard {...defaultProps} offscreenRecenterDelayMs={1000} />);
      expect(screen.queryByTestId("board-recenter")).toBeNull();
      act(() => { vi.advanceTimersByTime(999); });
      expect(screen.queryByTestId("board-recenter")).toBeNull();
      act(() => { vi.advanceTimersByTime(501); });
      const button = screen.getByTestId("board-recenter");
      expect(button.textContent).toContain("Recenter board");
      expect(button.className).toContain("left-1/2");
      expect(button.className).toContain("top-1/2");
      boardRect = { ...boardRect, left: 0, right: 390, x: 0 };
      act(() => { vi.advanceTimersByTime(500); });
      expect(screen.queryByTestId("board-recenter")).toBeNull();
    } finally {
      HTMLElement.prototype.getBoundingClientRect = original;
      vi.useRealTimers();
    }
  });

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

  it("does not declare a winner while final moves are replaying", () => {
    const gameOverBattle = {
      ...mockBattle,
      coinsToWin: 10,
      playerRobot: { ...mockBattle.playerRobot, coins: 10 },
    };
    const { rerender } = render(
      <GameBoard {...defaultProps} battle={gameOverBattle as any} isReplaying={true} />
    );
    expect(screen.queryByText(/ALPHA WINS!/i)).toBeNull();
    rerender(
      <GameBoard {...defaultProps} battle={gameOverBattle as any} isReplaying={false} />
    );
    expect(screen.getByText(/ALPHA WINS!/i)).toBeTruthy();
  });

  it("highlights a selected magnet pull zone and describes it accessibly", () => {
    const magnetBattle = {
      ...mockBattle,
      gridSize: 6,
      hazards: [{ type: "MAGNET", pos: { x: 2, y: 2 } }],
    };
    render(
      <GameBoard {...defaultProps} battle={magnetBattle as any} activeTile={{ x: 2, y: 2 }} />
    );
    expect(screen.getByTestId("magnet-pull-center")).toBeTruthy();
    expect(screen.getAllByTestId("magnet-pull-zone")).toHaveLength(8);
    expect(screen.getAllByLabelText(/in the pull zone of the magnet at column 3, row 3/i)).toHaveLength(8);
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
