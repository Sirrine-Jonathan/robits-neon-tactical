import { describe, it, expect } from "vitest";
import { TurnOrchestrator } from "../TurnOrchestrator";
import { Team, Direction, CommandType } from "../../../types";

describe("TurnOrchestrator - Hazards", () => {
  const mockBattle = {
    turnCount: 1,
    playerRobot: {
      id: "p1",
      name: "Alpha",
      team: Team.PLAYER,
      position: { x: 1, y: 1 },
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

  it("resolves a conveyor belt move", () => {
    const battleWithConveyor = {
      ...mockBattle,
      hazards: [
        { type: "CONVEYOR", pos: { x: 1, y: 0 }, dir: Direction.EAST }
      ],
    };

    const moves = {
      p1: [{ id: "c1", type: CommandType.MOVE_FORWARD }],
    };

    const { finalState } = TurnOrchestrator.executeTurn(
      battleWithConveyor as any,
      moves,
      true
    );

    // Initial (1,1) -> MOVE_FORWARD NORTH -> (1,0)
    // At (1,0) there is an EAST conveyor -> (2,0)
    expect(finalState.playerRobot.position).toEqual({ x: 2, y: 0 });
  });

  it("resolves a rotator hazard", () => {
    const battleWithRotator = {
      ...mockBattle,
      hazards: [
        { type: "ROTATOR_CW", pos: { x: 1, y: 1 } }
      ],
    };

    const moves = {
      p1: [{ id: "c1", type: CommandType.STAY }],
    };

    const { finalState } = TurnOrchestrator.executeTurn(
      battleWithRotator as any,
      moves,
      true
    );

    // Initial NORTH (0) -> ROTATOR_CW at end of turn -> EAST (1)
    expect(finalState.playerRobot.facing).toBe(Direction.EAST);
  });
});
