import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import BattleArena from "../BattleArena";
import { Team, Direction, CommandType } from "../../types";

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("../../contexts/AuthContext", () => ({
  useAuthOptional: () => null,
  useAuth: () => ({
    token: null,
    logout: vi.fn(),
    user: null,
    isAuthenticated: false,
  }),
}));

vi.mock("../../hooks/useGamePlayback", () => ({
  useGamePlayback: () => ({
    isReplaying: false,
    isSkipping: false,
    setIsSkipping: vi.fn(),
    isReplayingRef: { current: false },
    activeReplayId: null,
    currentCommandIndex: -1,
    completedPlayerIds: [],
    playTurnExecution: vi.fn(),
  }),
}));

vi.mock("../ScoreDisplay", () => ({ default: () => null }));
vi.mock("../Log", () => ({ Log: () => null }));
vi.mock("../FieldStatus", () => ({ FieldStatus: () => null }));
vi.mock("../common/Accordion.tsx", () => ({
  Accordion: ({ children }: any) => <div>{children}</div>,
}));
vi.mock("../HazardIntelContent", () => ({
  HazardIntelContent: () => null,
}));
vi.mock("../AdOverlay", () => ({ default: () => null }));
vi.mock("../game/GameBoard", () => ({ default: () => null }));
vi.mock("../PostGameSurveyModal.tsx", () => ({ default: () => null }));
vi.mock("../FeedbackButton.tsx", () => ({ default: () => null }));
vi.mock("../common/Modal", () => ({ default: () => null }));

const mockBattle = {
  gridSize: 12,
  coinsToWin: 10,
  turnSequencing: "SEQUENTIAL",
  turn: Team.PLAYER,
  phase: "PROGRAMMING",
  isThinking: false,
  walls: [],
  coins: [],
  hazards: [],
  turnCount: 1,
  playerRobot: {
    id: "p1",
    team: Team.PLAYER,
    name: "Alpha",
    position: { x: 0, y: 0 },
    facing: Direction.NORTH,
    coins: 3,
    currentHp: 100,
    maxHp: 100,
    color: "cyan",
    skipCommandFlag: false,
  },
  enemies: [],
};

describe("BattleArena exit match options", () => {
  it("exits directly with no confirmation in arcade mode", () => {
    const onQuit = vi.fn();
    render(
      <BattleArena
        onQuit={onQuit}
        battle={mockBattle as any}
        setBattle={vi.fn()}
        isMultiplayer={false}
      />
    );

    fireEvent.click(screen.getByTestId("circle-settings"));
    fireEvent.click(screen.getByRole("button", { name: /EXIT TO MENU/i }));

    expect(onQuit).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: /Save & Exit/i })).toBeNull();
    expect(screen.queryByText("Exit Match?")).toBeNull();
  });

  it("exits directly without a Save & Exit option in multiplayer", () => {
    const onQuit = vi.fn();
    render(
      <BattleArena
        onQuit={onQuit}
        battle={mockBattle as any}
        setBattle={vi.fn()}
        isMultiplayer={true}
        gameId="42"
      />
    );

    fireEvent.click(screen.getByTestId("circle-settings"));
    fireEvent.click(screen.getByRole("button", { name: /EXIT TO MENU/i }));

    expect(onQuit).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: /Save & Exit/i })).toBeNull();
    expect(screen.queryByText("Exit Match?")).toBeNull();
  });
});

describe("Polytopia circle buttons", () => {
  it("shows Menu, Players, Program, Cards in order at the bottom, program on top", () => {
    render(
      <BattleArena onQuit={vi.fn()} battle={mockBattle as any} setBattle={vi.fn()} isMultiplayer={false} />
    );
    const bar = screen.getByTestId("circle-bar");
    const labels = ["settings", "players", "program", "cards"].map(
      (id) => screen.getByTestId(`circle-${id}`)
    );
    labels.forEach((btn) => expect(bar.contains(btn)).toBe(true));
    // DOM order is the visual order.
    const order = Array.from(bar.querySelectorAll("button")).map((b) => b.getAttribute("data-testid"));
    expect(order).toEqual(["circle-settings", "circle-players", "circle-program", "circle-cards"]);
    labels.forEach((btn) => expect(btn.className).toContain("rounded-full"));
    // Active program strip is above the board area / circle bar.
    const strip = screen.getByTestId("active-program");
    expect(strip.className).toContain("bg-transparent");
    expect(strip.className).toContain("absolute");
    expect(strip.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId("circle-settings").textContent).toContain("Menu");
    expect(screen.getByTestId("menu-hamburger-icon")).toBeTruthy();
    // Players carries a position badge (1st/2nd/...) instead of coins.
    const positionBadge = screen.getByTestId("players-count");
    expect(positionBadge.textContent).toMatch(/^\d+(st|nd|rd|th)$/);
    expect(positionBadge.getAttribute("data-position-badge")).toBe("true");
    expect(screen.getByTestId("circle-players").getAttribute("aria-label")).toMatch(/Players \d+(st|nd|rd|th), you are in \d+(st|nd|rd|th) place with 3 coins/);
    // Board first: no panel until a circle button is tapped.
    expect(screen.getByTestId("circle-program")).toHaveProperty("ariaExpanded", "false");
    expect(screen.queryByTestId("arena-panel-program")).toBeNull();
  });

  it("each circle opens its own panel and closes the previous one", () => {
    render(
      <BattleArena onQuit={vi.fn()} battle={mockBattle as any} setBattle={vi.fn()} isMultiplayer={false} />
    );
    fireEvent.click(screen.getByTestId("circle-players"));
    const players = screen.getByTestId("arena-panel-players");
    expect(players.className).toContain("bottom-0"); expect(players.className).not.toContain("inset-0");
    // All four circles stay visible; the active one is a red X
    // in the same spot and closes its panel. No Back button.
    expect(screen.queryByTestId("panel-back")).toBeNull();
    const activePlayers = screen.getByTestId("circle-players");
    expect(activePlayers.className).toContain("bg-red-600");
    expect(activePlayers.getAttribute("aria-label")).toBe("Close players panel");
    expect(activePlayers.textContent).toContain("Close");
    expect(activePlayers.querySelector('[data-testid="circle-close-icon"]')).toBeTruthy();
    for (const id of ["settings", "program", "cards"]) {
      expect(screen.getByTestId(`circle-${id}`)).toBeTruthy();
    }
    // Another circle switches panels directly.
    fireEvent.click(screen.getByTestId("circle-cards"));
    expect(screen.queryByTestId("arena-panel-players")).toBeNull();
    const cardsPanel = screen.getByTestId("arena-panel-cards");
    expect(cardsPanel).toBeTruthy();
    // Panel-to-panel toggle is instant, no open animation.
    expect(cardsPanel.getAttribute("data-panel-state")).toBe("instant");
    expect(cardsPanel.className).not.toContain("arena-panel-open");
    // No visible title (and no "(private)") on the cards panel.
    expect(cardsPanel.querySelector("h2")).toBeNull();
    expect(cardsPanel.textContent).not.toContain("(private)");
    expect(cardsPanel.getAttribute("aria-label")).toBe("Cards");
    expect(screen.queryByTestId("arena-panel-players")).toBeNull();
    // The active Cards circle is now the red X; tapping it closes.
    expect(screen.getByTestId("circle-cards").className).toContain("bg-red-600");
    vi.useFakeTimers();
    fireEvent.click(screen.getByTestId("circle-cards"));
    // Close animates: panel stays mounted briefly, then unmounts.
    expect(screen.getByTestId("arena-panel-cards").getAttribute("data-panel-state")).toBe("closing");
    act(() => { vi.advanceTimersByTime(300); });
    expect(screen.queryByTestId("arena-panel-cards")).toBeNull();
    vi.useRealTimers();
    expect(screen.getByTestId("circle-cards")).toHaveProperty("ariaExpanded", "false");
  });

  it("program toggle shows unlocked then locked state", () => {
    const { rerender } = render(
      <BattleArena onQuit={vi.fn()} battle={mockBattle as any} setBattle={vi.fn()} isMultiplayer={false} />
    );
    expect(screen.getByTestId("program-lock-state").getAttribute("data-lock-state")).toBe("unlocked");
    expect(screen.getByTestId("program-unlock-icon")).toBeTruthy();
    expect(screen.getByTestId("circle-program").getAttribute("aria-label")).toBe("Program, unlocked");
    rerender(
      <BattleArena
        onQuit={vi.fn()}
        battle={{ ...mockBattle, phase: "EXECUTION" } as any}
        setBattle={vi.fn()}
        isMultiplayer={false}
        lockedMoves={[{ id: "m1", type: CommandType.STAY } as any]}
      />
    );
    expect(screen.getByTestId("program-lock-state").getAttribute("data-lock-state")).toBe("locked");
    expect(screen.getByTestId("program-lock-icon")).toBeTruthy();
    expect(screen.getByTestId("circle-program").getAttribute("aria-label")).toBe("Program, locked");
  });

  it("cards badge says New for unseen cards and clears when viewed", () => {
    localStorage.clear();
    const battle = {
      ...mockBattle,
      cardHandSize: 3,
      playerRobot: {
        ...mockBattle.playerRobot,
        cardHand: [
          { id: "new-1", type: CommandType.CARD_SIDESTEP_RIGHT },
          { id: "new-2", type: CommandType.CARD_U_TURN },
          { id: "new-3", type: CommandType.CARD_DOUBLE_FORWARD },
        ],
      },
    };
    render(<BattleArena onQuit={vi.fn()} battle={battle as any} setBattle={vi.fn()} isMultiplayer={false} />);
    const badge = screen.getByTestId("cards-count");
    expect(badge.textContent).toBe("New");
    expect(badge.getAttribute("data-new-badge")).toBe("true");
    expect(screen.getByTestId("circle-cards").getAttribute("aria-label")).toBe("Cards New, new cards unseen");
    fireEvent.click(screen.getByTestId("circle-cards"));
    // Viewing the panel clears it immediately.
    expect(screen.queryByTestId("cards-count")).toBeNull();
    fireEvent.click(screen.getByTestId("circle-cards"));
    expect(screen.queryByTestId("cards-count")).toBeNull();
    expect(screen.getByTestId("circle-cards").getAttribute("aria-label")).toBe("Cards");
  });
});

describe("Desktop Tabbed Rail", () => {
  it("renders rail tabs with registers and pinned lock, tab keyboard switches panels", () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn((query: string) => ({
      matches: query.includes("min-width: 1100px"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
      onchange: null,
    })) as any;
    try {
      render(
        <BattleArena onQuit={vi.fn()} battle={mockBattle as any} setBattle={vi.fn()} isMultiplayer={false} />
      );
      expect(screen.getByTestId("battle-arena").getAttribute("data-layout")).toBe("desktop-rail");
      expect(screen.getByTestId("desktop-rail")).toBeTruthy();
      const tablist = screen.getByRole("tablist", { name: "Game panels" });
      const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
      expect(tabs.map((t) => t.getAttribute("data-testid"))).toEqual([
        "circle-settings", "circle-program", "circle-cards",
      ]);
      expect(screen.queryByTestId("circle-players")).toBeNull();
      expect(screen.queryByTestId("arena-panel-players")).toBeNull();
      // Program tab selected by default; registers + lock persistent.
      expect(screen.getByTestId("circle-program").getAttribute("aria-selected")).toBe("true");
      expect(screen.getByTestId("arena-panel-program").getAttribute("role")).toBe("tabpanel");
      expect(screen.getByTestId("active-program")).toBeTruthy();
      expect(screen.getByTestId("rail-lock-program")).toBeTruthy();
      // ArrowRight from Program selects Cards; registers/lock stay.
      fireEvent.keyDown(screen.getByTestId("circle-program"), { key: "ArrowRight" });
      expect(screen.getByTestId("circle-cards").getAttribute("aria-selected")).toBe("true");
      expect(screen.getByTestId("arena-panel-cards")).toBeTruthy();
      expect(screen.getByTestId("active-program")).toBeTruthy();
      expect(screen.getByTestId("rail-lock-program")).toBeTruthy();
      // Clicking the selected tab never closes the rail panel.
      fireEvent.click(screen.getByTestId("circle-cards"));
      expect(screen.getByTestId("arena-panel-cards")).toBeTruthy();
      // Home jumps to Menu with exit still reachable.
      fireEvent.keyDown(screen.getByTestId("circle-cards"), { key: "Home" });
      expect(screen.getByTestId("arena-panel-settings")).toBeTruthy();
      expect(screen.getByRole("button", { name: /EXIT TO MENU/i })).toBeTruthy();
    } finally {
      window.matchMedia = original;
    }
  });
});
