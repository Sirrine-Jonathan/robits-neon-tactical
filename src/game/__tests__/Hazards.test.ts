import { describe, it, expect } from "vitest";
import { executeTurn } from "../rules";
import { Team, Direction, CommandType } from "../../types";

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

    const { finalState, snapshots } = executeTurn(
      battleWithConveyor as any,
      moves,
      true
    );

    // Initial (1,1) -> MOVE_FORWARD NORTH -> (1,0)
    // At (1,0) there is an EAST conveyor -> (2,0)
    expect(finalState.playerRobot.position).toEqual({ x: 2, y: 0 });
    expect(
      snapshots.find((snapshot) => snapshot.reason === "Conveyor Slide")?.phase
    ).toBe("ON_MOVE");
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

    const { finalState, snapshots } = executeTurn(
      battleWithRotator as any,
      moves,
      true
    );

    // Initial NORTH (0) -> ROTATOR_CW at end of turn -> EAST (1)
    expect(finalState.playerRobot.facing).toBe(Direction.EAST);
    expect(
      snapshots.find((snapshot) => snapshot.reason === "Environment: ROTATOR")
        ?.phase
    ).toBe("GLOBAL_TURN_END");
  });

  it("records the execution-opening spawner tick and its coin location", () => {
    const battleWithSpawner = {
      ...mockBattle,
      hazards: [
        {
          type: "COIN_SPAWNER",
          pos: { x: 4, y: 4 },
          interval: 2,
          nextSpawnTurn: 2,
        },
      ],
    };

    const { finalState, snapshots } = executeTurn(
      battleWithSpawner as any,
      {},
      true
    );

    const spawnEvent = snapshots.find(
      (snapshot) => snapshot.reason === "Spawned Coins"
    );
    expect(spawnEvent?.phase).toBe("EXECUTION_OPENING");
    expect(spawnEvent?.coins).toContainEqual({ x: 4, y: 4 });
    expect(finalState.coins).toContainEqual({ x: 4, y: 4 });
  });

  it("records magnet pulls after the acting robot's command sequence", () => {
    const battleWithMagnet = {
      ...mockBattle,
      hazards: [{ type: "MAGNET", pos: { x: 2, y: 2 } }],
    };
    const { finalState, snapshots } = executeTurn(
      battleWithMagnet as any,
      { p1: [{ id: "stay", type: CommandType.STAY }] },
      true
    );

    expect(finalState.playerRobot.position).toEqual({ x: 2, y: 2 });
    expect(
      snapshots.find((snapshot) => snapshot.reason === "Magnet Pull")?.phase
    ).toBe("AFTER_ROBOT_SEQUENCE");
  });

  it("records magnet sweeps after each command in interleaved mode", () => {
    const battleWithMagnet = {
      ...mockBattle,
      turnSequencing: "INTERLEAVED",
      hazards: [{ type: "MAGNET", pos: { x: 2, y: 2 } }],
    };
    const { finalState, snapshots } = executeTurn(
      battleWithMagnet as any,
      { p1: [{ id: "stay", type: CommandType.STAY }] },
      true
    );

    expect(finalState.playerRobot.position).toEqual({ x: 2, y: 2 });
    expect(
      snapshots.find((snapshot) => snapshot.reason === "Magnet Pull")?.phase
    ).toBe("AFTER_ROBOT_COMMAND");
  });
});
