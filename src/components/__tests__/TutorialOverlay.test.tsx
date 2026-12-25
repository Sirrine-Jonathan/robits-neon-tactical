import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import React from "react";
import { TutorialOverlay, parseTutorialStep, tutorialUrl } from "../TutorialOverlay";
import { CommandType } from "../../types";

// Spaced past the overlay's double-fire dedupe window.
const clickAndFlush = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el);
    await new Promise((r) => setTimeout(r, 70));
  });
};

const Targets = () => (
  <div>
    <div data-tutorial-target="tile-1-0" data-testid="conveyor-tile" tabIndex={-1}>conveyor</div>
    <div data-tutorial-target="tile-0-0" data-testid="other-tile" tabIndex={-1}>other</div>
    <div data-tutorial-target="circle-bar">circles</div>
    <div data-tutorial-target="board">board</div>
    <div data-tutorial-target="active-program">registers</div>
    <button type="button" data-tutorial-target="cards-toggle">Cards</button>
    <button type="button" data-tutorial-target="player-bot-0">Bot player</button>
    <button type="button" data-tutorial-target="card-card_double_forward">Double Forward</button>
    <button type="button" data-tutorial-target="card-trade-card_u_turn">Trade U-Turn</button>
    <button type="button" data-tutorial-target="players-toggle">Players</button>
    <button type="button" data-tutorial-target="program-toggle">Program</button>
    <button type="button" data-tutorial-target="cmd-move">FORWARD</button>
    <button type="button" data-tutorial-target="cmd-right">RIGHT</button>
    <button type="button" data-tutorial-target="queue-slot">queued</button>
    <button type="button" data-tutorial-target="lock-program">LOCK PROGRAM</button>
  </div>
);

describe("TutorialOverlay gated steps", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      left: 10, top: 10, width: 120, height: 40, right: 130, bottom: 50, x: 10, y: 10,
      toJSON: () => ({}),
    } as DOMRect);
  });

  it("step state round-trips through the tutorial query param", () => {
    expect(tutorialUrl()).toContain("tutorial=0");
    expect(parseTutorialStep("?tutorial=0&forceNew=true")).toBe(0);
    expect(parseTutorialStep("?tutorial=7")).toBe(7);
    expect(parseTutorialStep("?forceNew=true")).toBeNull();
  });

  it("walks the beats in short sentences and gates the scripted win", async () => {
    const onClose = vi.fn();
    const onStepChange = vi.fn();
    const { rerender } = render(
      <>
        <Targets />
        <TutorialOverlay onClose={onClose} onStepChange={onStepChange} battleState={{ turnCount: 1, playerCoins: 0, coinsToWin: 3 }} />
      </>
    );
    expect(screen.getByText("This is you. First to 3 coins wins.")).toBeTruthy();
    expect(onStepChange).toHaveBeenCalledWith(0, [], null);
    await clickAndFlush(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Tap Players.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    await clickAndFlush(screen.getByRole("button", { name: "Players" }));
    expect(screen.getByText("Tap a player to find them on the board.")).toBeTruthy();
    // Closing/reopening a panel can never trap: circle toggles
    // stay tappable even while another target is gated.
    fireEvent.click(screen.getByRole("button", { name: "Players" }));
    expect(screen.getByText("Tap a player to find them on the board.")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "Bot player" }));
    expect(screen.getByText("Tap a hazard to see what it does.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "FORWARD" }));
    fireEvent.click(screen.getByTestId("other-tile"));
    expect(screen.getByRole("alert").textContent).toContain("Not yet");
    await clickAndFlush(screen.getByTestId("conveyor-tile"));
    expect(screen.getByText("Tap it again to close that.")).toBeTruthy();
    await clickAndFlush(screen.getByTestId("conveyor-tile"));
    expect(screen.getByText("Tap Program.")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "Program" }));
    expect(screen.getByText("Tap RIGHT to program a move.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "FORWARD" }));
    expect(screen.getByText("Tap RIGHT to program a move.")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "RIGHT" }));
    expect(screen.getByText("Tap that move up top to remove it.")).toBeTruthy();
    expect(onStepChange).toHaveBeenLastCalledWith(7, [{ type: CommandType.TURN_RIGHT }], null);
    await clickAndFlush(screen.getByRole("button", { name: "queued" }));
    expect(screen.getByText("Tap Cards.")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "Cards" }));
    expect(screen.getByText("Tap Double Forward to use it.")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "Double Forward" }));
    expect(screen.getByText("Trade in U-Turn for a new card.")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "Trade U-Turn" }));
    expect(screen.getByText("Tap Program.")).toBeTruthy();
    expect(onStepChange).toHaveBeenLastCalledWith(11, [
      { type: CommandType.CARD_DOUBLE_FORWARD, cardId: "tutorial-card-double-forward" },
    ], "tutorial-card-u-turn");
    await clickAndFlush(screen.getByRole("button", { name: "Program" }));
    await clickAndFlush(screen.getByRole("button", { name: "FORWARD" }));
    await clickAndFlush(screen.getByRole("button", { name: "FORWARD" }));
    await clickAndFlush(screen.getByRole("button", { name: "RIGHT" }));
    await clickAndFlush(screen.getByRole("button", { name: "FORWARD" }));
    expect(screen.getByText("Tap LOCK PROGRAM. Empty slots just stay.")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "LOCK PROGRAM" }));
    expect(screen.getByText("Watch both programs play out.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Skip" }));
    rerender(
      <>
        <Targets />
        <TutorialOverlay onClose={onClose} onStepChange={onStepChange} battleState={{ turnCount: 2, playerCoins: 2, coinsToWin: 3 }} />
      </>
    );
    expect(await screen.findByText("Last turn sits above this turn.")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText(/Tap FORWARD twice to take the win\. \(0 of 2\)/)).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "FORWARD" }));
    expect(screen.getByText(/Tap FORWARD twice to take the win\. \(1 of 2\)/)).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "FORWARD" }));
    expect(screen.getByText("Tap LOCK PROGRAM.")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "LOCK PROGRAM" }));
    expect(onClose).toHaveBeenCalled();
    expect(localStorage.getItem("robits_tutorial_done")).toBe("1");
  });

  it("Back unprograms moves from later steps and they must be redone", async () => {
    const onStepChange = vi.fn();
    render(
      <>
        <Targets />
        <TutorialOverlay onClose={vi.fn()} onStepChange={onStepChange} initialStep={14} battleState={{ turnCount: 1, playerCoins: 0, coinsToWin: 3 }} />
      </>
    );
    expect(screen.getByText("Tap RIGHT to turn south.")).toBeTruthy();
    expect(onStepChange).toHaveBeenCalledWith(14, [
      { type: CommandType.CARD_DOUBLE_FORWARD, cardId: "tutorial-card-double-forward" },
      { type: CommandType.MOVE_FORWARD },
      { type: CommandType.MOVE_FORWARD },
    ], "tutorial-card-u-turn");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Tap FORWARD again.")).toBeTruthy();
    expect(onStepChange).toHaveBeenLastCalledWith(13, [
      { type: CommandType.CARD_DOUBLE_FORWARD, cardId: "tutorial-card-double-forward" },
      { type: CommandType.MOVE_FORWARD },
    ], "tutorial-card-u-turn");
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
  });

  it("hides while a move is playing and does not trap when the target is missing", async () => {
    const { rerender } = render(
      <>
        <button type="button" data-tutorial-target="cmd-move">FORWARD</button>
        <TutorialOverlay onClose={vi.fn()} battleState={{ turnCount: 1, playerCoins: 0, coinsToWin: 3 }} />
      </>
    );
    expect(screen.getByText("This is you. First to 3 coins wins.")).toBeTruthy();
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(false);
    const card = screen.getByRole("dialog");
    expect(card.className).toContain("pointer-events-none");
    rerender(
      <>
        <button type="button" data-tutorial-target="cmd-move">FORWARD</button>
        <TutorialOverlay onClose={vi.fn()} hidden battleState={{ turnCount: 1, playerCoins: 0, coinsToWin: 3 }} />
      </>
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByTestId("tutorial-spotlight")).toBeNull();
  });
});
