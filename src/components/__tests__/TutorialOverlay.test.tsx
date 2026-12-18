import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import React from "react";
import { TutorialOverlay } from "../TutorialOverlay";

const clickAndFlush = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el);
    await new Promise((r) => setTimeout(r, 5));
  });
};

const Targets = () => (
  <div>
    <div data-tutorial-target="board" data-testid="board">
      <button type="button">tile</button>
    </div>
    <button type="button" data-tutorial-target="players-toggle">Players</button>
    <button type="button" data-tutorial-target="program-toggle">Program</button>
    <button type="button" data-tutorial-target="cmd-move">MOVE</button>
    <button type="button" data-tutorial-target="cmd-left">LEFT</button>
    <button type="button" data-tutorial-target="special-shield">SHIELD</button>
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

  it("walks the deterministic two-turn win, gating every step", async () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <>
        <Targets />
        <TutorialOverlay onClose={onClose} battleState={{ turnCount: 1, playerCoins: 0, coinsToWin: 3 }} />
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Inspect the board")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Your move: Tap a tile/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "MOVE" }));
    expect(screen.getByText("Inspect the board")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Not yet");
    await clickAndFlush(screen.getByRole("button", { name: "tile" }));
    expect(screen.getByText("Toggle the players")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "Players" }));
    expect(screen.getByText("Toggle it back")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "Players" }));
    expect(screen.getByText("Toggle the program panel")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "Program" }));
    expect(screen.getByText("Open it back up")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "Program" }));
    expect(screen.getByText("Turn 1: drive east")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "MOVE" }));
    expect(screen.getByText("Turn 1: drive east")).toBeTruthy();
    expect(screen.getByText(/Your move: Press MOVE \(1 of 3\)/)).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "MOVE" }));
    await clickAndFlush(screen.getByRole("button", { name: "MOVE" }));
    expect(screen.getByText("Turn north")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "LOCK PROGRAM" }));
    expect(screen.getByText("Turn north")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "LEFT" }));
    expect(screen.getByText("Drive north")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "MOVE" }));
    await clickAndFlush(screen.getByRole("button", { name: "MOVE" }));
    expect(screen.getByText("Add a special")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "SHIELD" }));
    expect(screen.getByText("Lock turn 1")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "LOCK PROGRAM" }));
    expect(screen.getByText("Watch turn 1")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    rerender(
      <>
        <Targets />
        <TutorialOverlay onClose={onClose} battleState={{ turnCount: 2, playerCoins: 2, coinsToWin: 3 }} />
      </>
    );
    expect(await screen.findByText("Turn 2: take the win")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "MOVE" }));
    await clickAndFlush(screen.getByRole("button", { name: "MOVE" }));
    expect(screen.getByText("Lock turn 2")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "LOCK PROGRAM" }));
    expect(screen.getByText("You win")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Start playing" }) as HTMLButtonElement).disabled).toBe(true);
    rerender(
      <>
        <Targets />
        <TutorialOverlay onClose={onClose} battleState={{ turnCount: 3, playerCoins: 3, coinsToWin: 3 }} />
      </>
    );
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect((screen.getByRole("button", { name: "Start playing" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Start playing" }));
    expect(onClose).toHaveBeenCalled();
    expect(localStorage.getItem("robits_tutorial_done")).toBe("1");
  });

  it("Back revisits a completed gated step without redoing it, Skip always works", async () => {
    const onClose = vi.fn();
    render(
      <>
        <Targets />
        <TutorialOverlay onClose={onClose} battleState={{ turnCount: 1, playerCoins: 0, coinsToWin: 3 }} />
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await clickAndFlush(screen.getByRole("button", { name: "tile" }));
    expect(screen.getByText("Toggle the players")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Inspect the board")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("does not trap the player when the highlighted element is missing, and the card lets clicks through", async () => {
    const onClose = vi.fn();
    render(
      <>
        <button type="button" data-tutorial-target="cmd-move">MOVE</button>
        <TutorialOverlay onClose={onClose} battleState={{ turnCount: 1, playerCoins: 0, coinsToWin: 3 }} />
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Inspect the board")).toBeTruthy();
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(false);
    const card = screen.getByRole("dialog");
    expect(card.className).toContain("pointer-events-none");
    expect(card.className).toContain("[&_button]:pointer-events-auto");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Toggle the players")).toBeTruthy();
  });
});
