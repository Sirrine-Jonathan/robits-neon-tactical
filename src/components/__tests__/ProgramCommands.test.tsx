import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CommandType } from "../../types";
import { ProgramCommands } from "../ProgramCommands";

describe("ProgramCommands", () => {
  it("never shows a move preview (visualize it yourself)", () => {
    const props = {
      commandQueue: [{ id: "m1", type: CommandType.MOVE_FORWARD }],
      setCommandQueue: vi.fn(),
      addToQueue: vi.fn(),
      executeTurn: vi.fn(),
      battle: {
        phase: "PROGRAMMING",
        turnCount: 1,
        playerRobot: { id: "p1", facing: 0 },
        enemies: [],
      },
      isGameOver: false,
      isMultiplayer: false,
      isPending: false,
    };
    render(<ProgramCommands {...props} />);
    // Programming panel is open by default.
    expect(
      screen.getByRole("button", { name: "Program: collapse programming panel" })
    ).toHaveProperty("ariaExpanded", "true");
    expect(screen.queryByText(/preview/i)).toBeNull();
    expect(screen.queryByText(/projected/i)).toBeNull();
  });

  it("enables Lock Program when at least one command is queued", () => {
    const props = {
      commandQueue: [],
      setCommandQueue: vi.fn(),
      addToQueue: vi.fn(),
      executeTurn: vi.fn(),
      battle: {
        phase: "PROGRAMMING",
        turnCount: 1,
        playerRobot: { id: "p1", position: { x: 1, y: 1 }, facing: 0 },
        enemies: [],
      },
      isGameOver: false,
      isMultiplayer: false,
      isPending: false,
    };
    const { rerender } = render(<ProgramCommands {...props} />);

    // Two Lock buttons exist (mobile summary bar + desktop panel);
    // CSS hides one per breakpoint, jsdom sees both.
    for (const btn of screen.getAllByRole("button", { name: "LOCK PROGRAM" })) {
      expect(btn).toHaveProperty("disabled", true);
    }

    rerender(
      <ProgramCommands
        {...props}
        commandQueue={[{ id: "stay", type: CommandType.STAY }]}
      />
    );

    const lockButtons = screen.getAllByRole("button", { name: "LOCK PROGRAM" });
    for (const btn of lockButtons) {
      expect(btn).toHaveProperty("disabled", false);
    }
    fireEvent.click(lockButtons[0]);
    expect(props.executeTurn).toHaveBeenCalledOnce();
  });

  it("shows only the two chosen specials and the blast-drain limit", () => {
    const props = {
      commandQueue: [{ id: "s1", type: CommandType.SHOOT }],
      setCommandQueue: vi.fn(),
      addToQueue: vi.fn(),
      executeTurn: vi.fn(),
      battle: {
        phase: "PROGRAMMING",
        turnCount: 2,
        gridSize: 12,
        specialMoves: ["SHOOT", "BLAST"],
        playerRobot: { id: "p1", position: { x: 1, y: 1 }, facing: 1, drainedSlots: 1 },
        enemies: [],
      },
      isGameOver: false,
      isMultiplayer: false,
      isPending: false,
    };
    render(<ProgramCommands {...props} />);
    expect(screen.getByRole("button", { name: /Shoot:/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Blast:/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Shield:/ })).toBeNull();
    expect(screen.getAllByText(/Blast drain: 1 fewer programmable slot/).length).toBeGreaterThan(0);
    expect(screen.getByTestId("queued-readout").textContent).toContain("1: Shoot");
    expect(screen.getByTestId("queued-readout").textContent).toContain("6 of 7");
  });

  it("shows no buffer state next to Lock, and locking collapses the panel", () => {
    const props = {
      commandQueue: [],
      setCommandQueue: vi.fn(),
      addToQueue: vi.fn(),
      executeTurn: vi.fn(),
      battle: {
        phase: "EXECUTION",
        turnCount: 2,
        playerRobot: { id: "p1", position: { x: 1, y: 1 }, facing: 0 },
        enemies: [],
      },
      isGameOver: false,
      isMultiplayer: false,
      isPending: false,
      lockedMoves: [{ id: "m1", type: CommandType.STAY }],
    };
    const { rerender } = render(
      <ProgramCommands
        {...props}
        battle={{ ...props.battle, phase: "PROGRAMMING" }}
        lockedMoves={undefined}
        commandQueue={[{ id: "m1", type: CommandType.STAY }]}
      />
    );
    expect(screen.queryByText("Buffer empty")).toBeNull();
    expect(screen.queryByText(/queued/)).toBeNull();
    expect(document.getElementById("program-commands-sheet")?.className).toContain("block");
    // Locking collapses the programming panel.
    rerender(<ProgramCommands {...props} />);
    expect(document.getElementById("program-commands-sheet")?.className).toContain("hidden");
    expect(screen.queryByText("Buffer empty")).toBeNull();
    // It can be reopened to see the locked program.
    fireEvent.click(screen.getByRole("button", { name: "Program: expand programming panel" }));
    expect(document.getElementById("program-commands-sheet")?.className).toContain("block");
  });

  it("keeps the locked program fully visible during playback, no overlay or dimming", () => {
    const props = {
      commandQueue: [],
      setCommandQueue: vi.fn(),
      addToQueue: vi.fn(),
      executeTurn: vi.fn(),
      battle: {
        phase: "EXECUTION",
        turnCount: 2,
        playerRobot: { id: "p1", position: { x: 1, y: 1 }, facing: 0 },
        enemies: [],
      },
      isGameOver: false,
      isMultiplayer: false,
      isPending: false,
      // Queue was cleared on lock-in; the locked program is the
      // fallback so players can still see what they programmed.
      lastProgrammedMoves: [
        { id: "m1", type: CommandType.MOVE_FORWARD },
        { id: "m2", type: CommandType.STAY },
      ],
    };
    const { container } = render(<ProgramCommands {...props} />);
    const move = screen.getByRole("button", { name: /Forward \(locked\)/ });
    expect(move.className).not.toContain("opacity");
    expect(screen.getByRole("button", { name: /Stay \(locked\)/ })).toBeTruthy();
    expect(container.innerHTML).not.toContain("opacity-80");
    // Mobile sheet keeps its pre-desktop header with an X to close.
    expect(screen.getByRole("button", { name: "Close programming panel" })).toBeTruthy();
    expect(screen.queryByText("Buffer empty")).toBeNull();
  });

  it("offers Clear Buffer while programming (summary bar on desktop, sheet header on mobile)", () => {
    const props = {
      commandQueue: [{ id: "m1", type: CommandType.STAY }],
      setCommandQueue: vi.fn(),
      addToQueue: vi.fn(),
      executeTurn: vi.fn(),
      battle: {
        phase: "PROGRAMMING",
        turnCount: 1,
        playerRobot: { id: "p1", position: { x: 1, y: 1 }, facing: 0 },
        enemies: [],
      },
      isGameOver: false,
      isMultiplayer: false,
      isPending: false,
    };
    render(<ProgramCommands {...props} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Clear Buffer" })[0]);
    expect(props.setCommandQueue).toHaveBeenCalledWith([]);
    expect(screen.getByRole("button", { name: "Close programming panel" })).toBeTruthy();
  });
});

describe("Clear Buffer / Program locked slot", () => {
  const base = {
    setCommandQueue: vi.fn(),
    addToQueue: vi.fn(),
    executeTurn: vi.fn(),
    battle: {
      phase: "PROGRAMMING",
      turnCount: 1,
      playerRobot: { id: "p1", position: { x: 1, y: 1 }, facing: 0 },
      enemies: [],
    },
    isGameOver: false,
    isMultiplayer: false,
    isPending: false,
  };
  it("Clear Buffer always shows when not locked, disabled when empty", () => {
    const { rerender } = render(<ProgramCommands {...base} commandQueue={[]} />);
    const buttons = screen.getAllByRole("button", { name: "Clear Buffer" });
    expect(buttons.length).toBeGreaterThan(0);
    buttons.forEach((b) => expect((b as HTMLButtonElement).disabled).toBe(true));
    rerender(
      <ProgramCommands {...base} commandQueue={[{ id: "m1", type: CommandType.STAY }]} />
    );
    screen
      .getAllByRole("button", { name: "Clear Buffer" })
      .forEach((b) => expect((b as HTMLButtonElement).disabled).toBe(false));
  });
  it("shows Program locked instead of Clear Buffer when locked", () => {
    render(
      <ProgramCommands
        {...base}
        commandQueue={[]}
        lockedMoves={[{ id: "m1", type: CommandType.STAY }]}
      />
    );
    expect(screen.queryByRole("button", { name: "Clear Buffer" })).toBeNull();
    expect(screen.getAllByText("Program locked").length).toBeGreaterThan(0);
  });
});

describe("previous turn ghosts and cards modal", () => {
  const base = {
    setCommandQueue: vi.fn(),
    addToQueue: vi.fn(),
    executeTurn: vi.fn(),
    addCardToQueue: vi.fn(),
    setCardTrashId: vi.fn(),
    cardTrashId: null,
    isGameOver: false,
    isMultiplayer: false,
    isPending: false,
  };
  const battle = {
    phase: "PROGRAMMING",
    turnCount: 2,
    cardHandSize: 3,
    playerRobot: {
      id: "p1", position: { x: 1, y: 1 }, facing: 0,
      cardHand: [
        { id: "c1", type: CommandType.CARD_DOUBLE_FORWARD },
        { id: "c2", type: CommandType.CARD_BACKSTEP },
        { id: "c3", type: CommandType.CARD_U_TURN },
      ],
    },
    enemies: [],
  };

  it("greys previous moves in top right of empty registers, no previous row", () => {
    render(
      <ProgramCommands
        {...base}
        battle={battle}
        commandQueue={[{ id: "m1", type: CommandType.STAY }]}
        lastProgrammedMoves={[
          { id: "p1m", type: CommandType.MOVE_FORWARD },
          { id: "p2m", type: CommandType.TURN_LEFT },
          { id: "p3m", type: CommandType.CARD_BACKSTEP },
        ]}
      />
    );
    // Slot 1 is filled, so its previous Forward ghost is gone;
    // slots 2-3 show their previous moves, later empties none.
    const ghosts = screen.getAllByTestId("previous-ghost");
    expect(ghosts).toHaveLength(2);
    ghosts.forEach((g) => {
      expect(g.className).toContain("absolute");
      expect(g.className).toContain("right-1");
      expect(g.className).toContain("top-1");
      expect(g.className).toContain("grayscale");
    });
    expect(screen.getByRole("img", { name: "Empty register 2. Previous turn: Turn left" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Empty register 3. Previous turn: Backstep" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Previous turn" })).toBeNull();
    expect(screen.getByTestId("previous-program").className).toContain("sr-only");
    expect(screen.getByTestId("previous-program").textContent).toContain("1: Forward");
  });

  it("hides cards behind a textless PlayingCardsFan icon link with count badge; modal plays/trashes", () => {
    render(<ProgramCommands {...base} battle={battle} commandQueue={[]} />);
    // One copy per breakpoint, each inside an existing row
    // (desktop summary bar / mobile sheet header, like Clear
    // Buffer); CSS shows only one. No dedicated cards row.
    const links = screen.getAllByRole("button", { name: "Open cards" });
    expect(links).toHaveLength(2);
    const link = links[1];
    expect(link.textContent?.trim()).toBe("3");
    screen.getAllByTestId("cards-count").forEach((badge) => expect(badge.textContent).toBe("3"));
    // Mobile copy shares the Clear Buffer / close header row.
    const headerRow = link.parentElement!;
    expect(headerRow.textContent).toContain("Clear Buffer");
    expect(headerRow.querySelector('[aria-label="Close programming panel"]')).toBeTruthy();
    // Desktop copy shares the summary bar with Program/Clear Buffer.
    const summaryRow = links[0].parentElement!;
    expect(summaryRow.textContent).toContain("Program");
    expect(summaryRow.textContent).toContain("Clear Buffer");
    expect(link.querySelector("svg.lucide-playing-cards-fan")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Double Forward")).toBeNull();

    fireEvent.click(link);
    const dialog = screen.getByRole("dialog", { name: "Your private card hand" });
    expect(dialog).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Play Double Forward card in a register slot" }));
    expect(base.addCardToQueue).toHaveBeenCalledWith(
      expect.objectContaining({ id: "c1", type: CommandType.CARD_DOUBLE_FORWARD })
    );
    fireEvent.click(screen.getByRole("button", { name: "Trash Backstep card this turn" }));
    expect(base.setCardTrashId).toHaveBeenCalledWith("c2");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(link);
  });
});
