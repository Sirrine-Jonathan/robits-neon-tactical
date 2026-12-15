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
});
