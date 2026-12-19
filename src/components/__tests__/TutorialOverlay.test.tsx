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

  it("jumps straight to inspecting the conveyor, gating every step, no welcome or closing slide", async () => {
    const onClose = vi.fn();
    const onStepChange = vi.fn();
    const { rerender } = render(
      <>
        <Targets />
        <TutorialOverlay onClose={onClose} onStepChange={onStepChange} battleState={{ turnCount: 1, playerCoins: 0, coinsToWin: 3 }} />
      </>
    );
    // No welcome step: the first teaching point is the conveyor,
    // and it is focused for keyboard players.
    expect(screen.queryByText("Welcome to Robits")).toBeNull();
    expect(screen.getByText("Inspect the conveyor")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByTestId("conveyor-tile"));
    expect(onStepChange).toHaveBeenCalledWith(0, []);
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    // Incorrect moves cannot be programmed, and other tiles and
    // the players/program toggles are blocked too.
    fireEvent.click(screen.getByRole("button", { name: "FORWARD" }));
    fireEvent.click(screen.getByTestId("other-tile"));
    fireEvent.click(screen.getByRole("button", { name: "Players" }));
    fireEvent.click(screen.getByRole("button", { name: "Program" }));
    expect(screen.getByText("Inspect the conveyor")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Not yet");
    await clickAndFlush(screen.getByTestId("conveyor-tile"));
    expect(screen.getByText("Dismiss the inspection")).toBeTruthy();
    await clickAndFlush(screen.getByTestId("conveyor-tile"));
    // Deliberate wrong move, then remove it by clicking it.
    expect(screen.getByText("Program a wrong move")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "FORWARD" }));
    expect(screen.getByText("Program a wrong move")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "RIGHT" }));
    expect(screen.getByText("Remove that move")).toBeTruthy();
    expect(onStepChange).toHaveBeenLastCalledWith(3, [CommandType.TURN_RIGHT]);
    await clickAndFlush(screen.getByRole("button", { name: "queued" }));
    expect(screen.getByText("Ride the conveyor")).toBeTruthy();
    expect(onStepChange).toHaveBeenLastCalledWith(4, []);
    await clickAndFlush(screen.getByRole("button", { name: "FORWARD" }));
    expect(screen.getByText("Drive east")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "FORWARD" }));
    expect(screen.getByText(/Your move: Press FORWARD \(1 of 2\)/)).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "FORWARD" }));
    expect(screen.getByText("Turn south")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "RIGHT" }));
    expect(screen.getByText("Drive south")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "FORWARD" }));
    expect(screen.getByText("Lock with empty slots")).toBeTruthy();
    expect(onStepChange).toHaveBeenLastCalledWith(8, [
      CommandType.MOVE_FORWARD, CommandType.MOVE_FORWARD, CommandType.MOVE_FORWARD,
      CommandType.TURN_RIGHT, CommandType.MOVE_FORWARD,
    ]);
    await clickAndFlush(screen.getByRole("button", { name: "LOCK PROGRAM" }));
    expect(screen.getByText("Watch turn 1")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    // Focus goes to an enabled control, never the heading text
    // (Next is disabled while waiting, so Skip takes focus).
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Skip" }));
    rerender(
      <>
        <Targets />
        <TutorialOverlay onClose={onClose} onStepChange={onStepChange} battleState={{ turnCount: 2, playerCoins: 2, coinsToWin: 3 }} />
      </>
    );
    expect(await screen.findByText("Turn 2: take the win")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "FORWARD" }));
    await clickAndFlush(screen.getByRole("button", { name: "FORWARD" }));
    expect(screen.getByText("Lock turn 2")).toBeTruthy();
    // Locking the winning program ends the tutorial: no last slide.
    await clickAndFlush(screen.getByRole("button", { name: "LOCK PROGRAM" }));
    expect(onClose).toHaveBeenCalled();
    expect(localStorage.getItem("robits_tutorial_done")).toBe("1");
    expect(screen.queryByText("You win")).toBeNull();
  });

  it("Back unprograms moves from later steps and they must be redone", async () => {
    const onStepChange = vi.fn();
    render(
      <>
        <Targets />
        <TutorialOverlay onClose={vi.fn()} onStepChange={onStepChange} initialStep={6} battleState={{ turnCount: 1, playerCoins: 0, coinsToWin: 3 }} />
      </>
    );
    // Restored from the query param: queue for step 6 is 3 FORWARDs.
    expect(screen.getByText("Turn south")).toBeTruthy();
    expect(onStepChange).toHaveBeenCalledWith(6, [
      CommandType.MOVE_FORWARD, CommandType.MOVE_FORWARD, CommandType.MOVE_FORWARD,
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Drive east")).toBeTruthy();
    expect(onStepChange).toHaveBeenLastCalledWith(5, [CommandType.MOVE_FORWARD]);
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
    expect(screen.getByText("Inspect the conveyor")).toBeTruthy();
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
