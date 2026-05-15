import { describe, it, expect, vi } from "vitest";
import { TurnOrchestrator } from "../TurnOrchestrator";
import { Team, Direction, CommandType } from "../../../types";

describe("TurnOrchestrator", () => {
  const mockBattle = {
    turnCount: 1,
    playerRobot: {
      id: "p1",
      name: "Alpha",
      team: Team.PLAYER,
      position: { x: 5, y: 5 },
      facing: Direction.NORTH,
      coins: 0,
      color: "blue",
    },
    enemies: [],
    walls: [],
    coins: [],
    hazards: [],
    phase: "PROGRAMMING",
    turn: Team.PLAYER,
  };

  it("executes a simple move command", () => {
    const moves = {
      p1: [{ id: "c1", type: CommandType.MOVE_FORWARD }],
    };

    const { finalState, snapshots } = TurnOrchestrator.executeTurn(
      mockBattle as any,
      moves,
      true
    );

    // Initial position was (5,5), NORTH move -> (5,4)
    expect(finalState.playerRobot.position).toEqual({ x: 5, y: 4 });
    expect(finalState.turnCount).toBe(2);
    expect(snapshots.length).toBeGreaterThan(0);
    expect(snapshots.some((s) => s.reason.includes("Moved"))).toBe(true);
  });

  it("handles rotations", () => {
    const moves = {
      p1: [{ id: "c1", type: CommandType.TURN_RIGHT }],
    };

    const { finalState } = TurnOrchestrator.executeTurn(
      mockBattle as any,
      moves,
      true
    );

    // NORTH (0) + 1 -> EAST (1)
    expect(finalState.playerRobot.facing).toBe(Direction.EAST);
  });

  it("detects win condition", () => {
    // Put a coin at (5,4)
    const battleWithCoin = {
      ...mockBattle,
      coins: [{ x: 5, y: 4 }],
      playerRobot: { ...mockBattle.playerRobot, coins: 9 }, // Need 1 more to win
    };

    const moves = {
      p1: [{ id: "c1", type: CommandType.MOVE_FORWARD }],
    };

    const { finalState } = TurnOrchestrator.executeTurn(
      battleWithCoin as any,
      moves,
      true
    );

    expect(finalState.playerRobot.coins).toBe(10);
  });
});
