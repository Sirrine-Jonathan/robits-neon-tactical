import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import BattleArena from "../BattleArena";
import { Team, Direction } from "../../types";

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("../../contexts/AuthContext", () => ({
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
vi.mock("../ProgramCommands", () => ({ ProgramCommands: () => null }));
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
    coins: 0,
    currentHp: 100,
    maxHp: 100,
    color: "cyan",
    skipCommandFlag: false,
  },
  enemies: [],
};

describe("BattleArena exit match options", () => {
  it("offers Save & Exit in arcade mode", () => {
    const onQuit = vi.fn();
    render(
      <BattleArena
        onQuit={onQuit}
        battle={mockBattle as any}
        setBattle={vi.fn()}
        isMultiplayer={false}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /EXIT TO MENU/i }));

    expect(screen.getByRole("button", { name: "Save & Exit" })).toBeTruthy();
    expect(onQuit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Save & Exit" }));
    expect(onQuit).toHaveBeenCalledOnce();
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

    fireEvent.click(screen.getByRole("button", { name: /EXIT TO MENU/i }));

    expect(onQuit).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: /Save & Exit/i })).toBeNull();
    expect(screen.queryByText("Exit Match?")).toBeNull();
  });
});
