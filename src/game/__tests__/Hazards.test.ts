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

  it("sweeps magnets once at the end of the turn, not after each command", () => {
    const battleWithMagnet = {
      ...mockBattle,
      turnSequencing: "INTERLEAVED",
      hazards: [{ type: "MAGNET", pos: { x: 2, y: 1 } }],
    };
    // Robot starts adjacent to the magnet at (1,1) facing north and
    // moves away; a per-command sweep would stick it onto (2,1)
    // before it could leave. End-of-turn only: it escapes to (1,0),
    // which is still diagonally adjacent, so the final sweep pulls
    // it in exactly once, at GLOBAL_TURN_END.
    const { finalState, snapshots } = executeTurn(
      battleWithMagnet as any,
      { p1: [{ id: "move", type: CommandType.MOVE_FORWARD }] },
      true
    );

    const pulls = snapshots.filter((snapshot) => snapshot.reason === "Magnet Pull");
    expect(pulls).toHaveLength(1);
    expect(pulls[0]?.phase).toBe("GLOBAL_TURN_END");
    // Playback animation data: slide from the robot's tile into
    // the magnet tile instead of teleporting.
    expect(pulls[0]?.effect).toMatchObject({
      kind: "MAGNET",
      robotId: "p1",
      from: { x: 1, y: 0 },
      to: { x: 2, y: 1 },
    });
    expect(finalState.playerRobot.position).toEqual({ x: 2, y: 1 });
  });

  it("lets a robot pass adjacent to a magnet and leave during the turn", () => {
    const battleWithMagnet = {
      ...mockBattle,
      turnSequencing: "INTERLEAVED",
      playerRobot: { ...mockBattle.playerRobot, position: { x: 1, y: 5 }, facing: Direction.NORTH },
      hazards: [{ type: "MAGNET", pos: { x: 2, y: 2 } }],
    };
    // (1,5) north x5 passes diagonally/adjacent to the magnet at
    // (2,2) mid-turn and ends at (1,0), out of its reach. A
    // per-command sweep would have stuck it onto (2,2).
    const { finalState, snapshots } = executeTurn(
      battleWithMagnet as any,
      {
        p1: Array.from({ length: 5 }, (_, i) => ({
          id: `m${i}`,
          type: CommandType.MOVE_FORWARD,
        })),
      },
      true
    );
    expect(snapshots.some((snapshot) => snapshot.reason === "Magnet Pull")).toBe(false);
    expect(finalState.playerRobot.position).toEqual({ x: 1, y: 0 });
  });
});
