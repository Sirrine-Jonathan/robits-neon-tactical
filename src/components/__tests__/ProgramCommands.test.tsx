import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CommandType } from "../../types";
import { ProgramCommands } from "../ProgramCommands";

describe("ProgramCommands", () => {
  it("shows preview when enabled with no planned commands", () => {
    const props = {
      commandQueue: [],
      setCommandQueue: vi.fn(),
      addToQueue: vi.fn(),
      executeTurn: vi.fn(),
      battle: {
        phase: "PROGRAMMING",
        turnCount: 1,
        playerRobot: { id: "p1" },
      },
      isGameOver: false,
      isMultiplayer: false,
      isPending: false,
      lockedMoves: null,
      playerLockStatus: [],
      previewResult: null,
      showPreview: true,
    };

    render(<ProgramCommands {...props} />);

    expect(screen.getByText("Preview planned commands")).toBeTruthy();
    expect(
      screen.getByText("Queue commands to preview their projected outcome.")
    ).toBeTruthy();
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
        playerRobot: { id: "p1" },
      },
      isGameOver: false,
      isMultiplayer: false,
      isPending: false,
      lockedMoves: null,
      playerLockStatus: [],
      previewResult: null,
    };
    const { rerender } = render(<ProgramCommands {...props} />);

    expect(screen.getByRole("button", { name: "LOCK PROGRAM" })).toHaveProperty(
      "disabled",
      true
    );

    rerender(
      <ProgramCommands
        {...props}
        commandQueue={[{ id: "stay", type: CommandType.STAY }]}
      />
    );

    expect(screen.getByRole("button", { name: "LOCK PROGRAM" })).toHaveProperty(
      "disabled",
      false
    );
    fireEvent.click(screen.getByRole("button", { name: "LOCK PROGRAM" }));
    expect(props.executeTurn).toHaveBeenCalledOnce();
  });
});
