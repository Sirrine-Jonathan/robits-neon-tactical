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
    <button type="button" data-tutorial-target="cmd-move">MOVE</button>
    <button type="button" data-tutorial-target="cmd-left">LEFT</button>
    <button type="button" data-tutorial-target="special-shield">SHIELD</button>
    <div data-tutorial-target="players">players</div>
    <button type="button" data-tutorial-target="lock-program">LOCK PROGRAM</button>
  </div>
);

describe("TutorialOverlay gated steps", () => {
  beforeEach(() => {
    localStorage.clear();
    // jsdom rects are all zero; give targets a real size so the
    // overlay treats them as visible, like a browser would.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      left: 10, top: 10, width: 120, height: 40, right: 130, bottom: 50, x: 10, y: 10,
      toJSON: () => ({}),
    } as DOMRect);
  });

  it("only advances a gated step when the highlighted element is used", async () => {
    const onClose = vi.fn();
    render(
      <>
        <Targets />
        <TutorialOverlay onClose={onClose} />
      </>
    );
    // Welcome is informational: Next works.
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Inspect the board")).toBeTruthy();
    // Next is gated until a tile is tapped.
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Your move: Tap a tile/)).toBeTruthy();
    // Clicking another tutorial target is ignored and does not advance.
    fireEvent.click(screen.getByRole("button", { name: "MOVE" }));
    expect(screen.getByText("Inspect the board")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Not yet");
    // Acting on the board advances.
    await clickAndFlush(screen.getByRole("button", { name: "tile" }));
    expect(screen.getByText("Queue a move")).toBeTruthy();
    // Locking early is blocked.
    fireEvent.click(screen.getByRole("button", { name: "LOCK PROGRAM" }));
    expect(screen.getByText("Queue a move")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "MOVE" }));
    expect(screen.getByText("Queue a turn")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "LEFT" }));
    expect(screen.getByText("Add a special")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "SHIELD" }));
    expect(screen.getByText("Watch the players")).toBeTruthy();
    // Informational spotlight step: Next works.
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Lock your program")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "LOCK PROGRAM" }));
    expect(screen.getByText("You are ready")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start playing" }));
    expect(onClose).toHaveBeenCalled();
    expect(localStorage.getItem("robits_tutorial_done")).toBe("1");
  });

  it("Back revisits a completed gated step without redoing it, Skip always works", async () => {
    const onClose = vi.fn();
    render(
      <>
        <Targets />
        <TutorialOverlay onClose={onClose} />
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await clickAndFlush(screen.getByRole("button", { name: "tile" }));
    expect(screen.getByText("Queue a move")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Inspect the board")).toBeTruthy();
    // Already completed: Next is enabled again.
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("does not trap the player when the highlighted element is missing, and the card lets clicks through", async () => {
    const onClose = vi.fn();
    // No board target rendered at all (e.g. panel collapsed).
    render(
      <>
        <button type="button" data-tutorial-target="cmd-move">MOVE</button>
        <TutorialOverlay onClose={onClose} />
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Inspect the board")).toBeTruthy();
    // Gated step, but its element is not on screen: Next still works.
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(false);
    // The card body passes clicks through so it cannot block the
    // highlighted element; only its buttons take clicks.
    const card = screen.getByRole("dialog");
    expect(card.className).toContain("pointer-events-none");
    expect(card.className).toContain("[&_button]:pointer-events-auto");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Queue a move")).toBeTruthy();
    await clickAndFlush(screen.getByRole("button", { name: "MOVE" }));
    expect(screen.getByText("Queue a turn")).toBeTruthy();
  });
});
