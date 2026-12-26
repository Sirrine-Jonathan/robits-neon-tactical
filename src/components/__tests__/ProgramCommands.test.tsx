import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CommandType } from "../../types";
import { ActiveProgramBar, CardsPanelContent, ProgramPanelContent } from "../ProgramCommands";

const baseBattle = {
  phase: "PROGRAMMING",
  turnCount: 1,
  playerRobot: { id: "p1", position: { x: 1, y: 1 }, facing: 0 },
  enemies: [],
};
const base = {
  commandQueue: [] as any[],
  setCommandQueue: vi.fn(),
  addToQueue: vi.fn(),
  executeTurn: vi.fn(),
  battle: baseBattle,
  isGameOver: false,
  isMultiplayer: false,
  isPending: false,
};

describe("ActiveProgramBar (top strip)", () => {
  it("shows the active program registers and never a move preview", () => {
    render(
      <ActiveProgramBar
        {...base}
        commandQueue={[{ id: "m1", type: CommandType.MOVE_FORWARD }]}
      />
    );
    expect(screen.getByTestId("active-program")).toBeTruthy();
    // Slots only at the top: no turn/phase text in the strip.
    expect(screen.queryByTestId("turn-phase")).toBeNull();
    expect(screen.getByTestId("active-program").textContent).not.toContain("Turn 1");
    expect(screen.getByRole("button", { name: "Forward, click to remove" })).toBeTruthy();
    expect(screen.getAllByTestId("empty-register")).toHaveLength(6);
    expect(screen.queryByText(/preview/i)).toBeNull();
    expect(screen.queryByText(/projected/i)).toBeNull();
  });

  it("shows previous moves greyed above the register each was for", () => {
    render(
      <ActiveProgramBar
        {...base}
        battle={{
          ...baseBattle,
          turnCount: 2,
          cardHandSize: 3,
          playerRobot: { ...baseBattle.playerRobot, cardHand: [] },
        }}
        commandQueue={[{ id: "m1", type: CommandType.STAY }]}
        lastProgrammedMoves={[
          { id: "p1m", type: CommandType.MOVE_FORWARD },
          { id: "p2m", type: CommandType.TURN_LEFT },
          { id: "p3m", type: CommandType.CARD_SIDESTEP_RIGHT },
        ]}
      />
    );
    const previous = screen.getAllByTestId("previous-move");
    expect(previous).toHaveLength(7);
    expect(previous.slice(0, 3).map((el) => el.getAttribute("data-slot-index"))).toEqual(["0", "1", "2"]);
    previous.forEach((el) => {
      expect(el.className).toContain("grayscale");
      expect(el.className).toContain("flex-1");
    });
    expect(screen.getByTestId("previous-program-row").compareDocumentPosition(screen.getByTestId("program-registers")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId("previous-ghost")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Previous turn" })).toBeNull();
    expect(screen.getByTestId("previous-program").className).toContain("sr-only");
    expect(screen.getByTestId("previous-program").textContent).toContain("1: Forward");
    expect(screen.getByTestId("previous-program").textContent).toContain("above the register");
  });

  it("highlights the user's current playback move and greys played moves", () => {
    render(
      <ActiveProgramBar
        {...base}
        battle={{ ...baseBattle, phase: "EXECUTION", turnCount: 2 }}
        lastProgrammedMoves={{ commands: [
          { id: "m1", type: CommandType.MOVE_FORWARD },
          { id: "m2", type: CommandType.TURN_LEFT },
          { id: "m3", type: CommandType.STAY },
        ] }}
        playback={{ isReplaying: true, activeReplayId: "p1", currentCommandIndex: 1, executedMoveCounts: { p1: 1 } }}
      />
    );
    const played = screen.getByRole("button", { name: "Forward (already played)" });
    const current = screen.getByRole("button", { name: "Turn left (playing now)" });
    const upcoming = screen.getByRole("button", { name: "Stay (locked)" });
    expect(played.getAttribute("data-playback-state")).toBe("played");
    expect(played.className).toContain("grayscale");
    expect(played.className).toContain("opacity-45");
    expect(current.getAttribute("data-playback-state")).toBe("current");
    expect(current.getAttribute("aria-current")).toBe("step");
    expect(current.className).toContain("border-amber-300");
    expect(current.className).toContain("ring-2");
    expect(upcoming.getAttribute("data-playback-state")).toBe("upcoming");
    expect(upcoming.className).not.toContain("grayscale");
  });

  it("does not highlight the user's slot while another player is playing", () => {
    render(
      <ActiveProgramBar
        {...base}
        battle={{ ...baseBattle, phase: "EXECUTION", turnCount: 2 }}
        lastProgrammedMoves={[
          { id: "m1", type: CommandType.MOVE_FORWARD },
          { id: "m2", type: CommandType.STAY },
        ]}
        playback={{ isReplaying: true, activeReplayId: "enemy-1", currentCommandIndex: 1, executedMoveCounts: { p1: 1 } }}
      />
    );
    expect(screen.getByRole("button", { name: "Forward (already played)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stay (locked)" }).getAttribute("data-playback-state")).toBe("upcoming");
  });

  it("keeps the locked program fully visible during playback, no overlay or dimming", () => {
    const { container } = render(
      <ActiveProgramBar
        {...base}
        battle={{ ...baseBattle, phase: "EXECUTION", turnCount: 2 }}
        lastProgrammedMoves={[
          { id: "m1", type: CommandType.MOVE_FORWARD },
          { id: "m2", type: CommandType.STAY },
        ]}
        turnPhaseText="Turn 2 · Playback"
      />
    );
    const move = screen.getByRole("button", { name: /Forward \(locked\)/ });
    expect(move.className).not.toContain("opacity");
    expect(screen.getByRole("button", { name: /Stay \(locked\)/ })).toBeTruthy();
    expect(container.innerHTML).not.toContain("opacity-80");
  });
});

describe("ProgramPanelContent", () => {
  it("enables Lock Program when at least one command is queued", () => {
    const props = { ...base, executeTurn: vi.fn() };
    const { rerender } = render(<ProgramPanelContent {...props} />);
    expect(screen.getByRole("button", { name: "LOCK PROGRAM" })).toHaveProperty("disabled", true);
    rerender(
      <ProgramPanelContent {...props} commandQueue={[{ id: "stay", type: CommandType.STAY }]} />
    );
    const lock = screen.getByRole("button", { name: "LOCK PROGRAM" });
    expect(lock).toHaveProperty("disabled", false);
    fireEvent.click(lock);
    expect(props.executeTurn).toHaveBeenCalledOnce();
  });

  it("constant palette is Left, Forward, Right, Stay; converted moves are cards only", () => {
    const { container } = render(
      <ProgramPanelContent
        {...base}
        battle={{
          ...baseBattle,
          turnCount: 2,
          gridSize: 12,
          specialMoves: ["SHOOT", "BLAST"],
          playerRobot: { ...baseBattle.playerRobot, facing: 1, drainedSlots: 1 },
        }}
      />
    );
    const palette = container.querySelector('[data-testid="move-commands"]')!;
    expect([...palette.querySelectorAll("button")].map((b) => b.textContent?.trim()))
      .toEqual(["LEFT", "FORWARD", "RIGHT", "STAY"]);
    expect(screen.queryByRole("button", { name: /Backward/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Shoot:/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Blast:/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Laser/ })).toBeNull();
    expect(container.querySelector('[data-testid="special-commands"]')).toBeNull();
    expect(screen.getByText(/Blast drain: 1 fewer programmable slot/)).toBeTruthy();
  });

  it("Clear Buffer always shows when not locked, disabled when empty", () => {
    const props = { ...base, setCommandQueue: vi.fn() };
    const { rerender } = render(<ProgramPanelContent {...props} />);
    expect(screen.getByRole("button", { name: "Clear Buffer" })).toHaveProperty("disabled", true);
    rerender(
      <ProgramPanelContent {...props} commandQueue={[{ id: "m1", type: CommandType.STAY }]} />
    );
    const clear = screen.getByRole("button", { name: "Clear Buffer" });
    expect(clear).toHaveProperty("disabled", false);
    fireEvent.click(clear);
    expect(props.setCommandQueue).toHaveBeenCalledWith([]);
  });

  it("shows Program locked instead of Clear Buffer when locked", () => {
    render(
      <ProgramPanelContent
        {...base}
        battle={{ ...baseBattle, phase: "EXECUTION", turnCount: 2 }}
        lockedMoves={[{ id: "m1", type: CommandType.STAY }]}
      />
    );
    expect(screen.queryByRole("button", { name: "Clear Buffer" })).toBeNull();
    expect(screen.getByText("Program locked")).toBeTruthy();
    expect(screen.queryByText("Buffer empty")).toBeNull();
  });
});

describe("CardsPanelContent", () => {
  const cardBase = {
    ...base,
    addCardToQueue: vi.fn(),
    setCardTrashId: vi.fn(),
    cardTrashId: null,
    battle: {
      ...baseBattle,
      turnCount: 2,
      cardHandSize: 3,
      playerRobot: {
        ...baseBattle.playerRobot,
        cardHand: [
          { id: "c1", type: CommandType.CARD_DOUBLE_FORWARD },
          { id: "c2", type: CommandType.CARD_SIDESTEP_RIGHT },
          { id: "c3", type: CommandType.CARD_U_TURN },
        ],
      },
    },
  };

  it("plays and trashes cards from the hand", () => {
    render(<CardsPanelContent {...cardBase} />);
    fireEvent.click(screen.getByRole("button", { name: "Play Double Forward card in a register slot" }));
    expect(cardBase.addCardToQueue).toHaveBeenCalledWith(
      expect.objectContaining({ id: "c1", type: CommandType.CARD_DOUBLE_FORWARD })
    );
    fireEvent.click(screen.getByRole("button", { name: "Trade in Sidestep Right card this turn" }));
    expect(cardBase.setCardTrashId).toHaveBeenCalledWith("c2");
  });

  it("explains when cards are off in this game", () => {
    render(
      <CardsPanelContent
        {...cardBase}
        battle={{ ...cardBase.battle, cardHandSize: 0 }}
      />
    );
    expect(screen.getByText(/Cards are off in this game/)).toBeTruthy();
  });
});
