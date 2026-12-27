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
      snapshots.find((snapshot) =>
        snapshot.reason.startsWith("Conveyor carried")
      )?.phase
    ).toBe("AFTER_REGISTER");
  });

  it("ignores and drops legacy turn-end hazards from saved boards", () => {
    const battleWithLegacy = {
      ...mockBattle,
      hazards: [
        { type: "ROTATOR_CW", pos: { x: 1, y: 1 } },
        { type: "PUSHER", pos: { x: 1, y: 1 }, dir: Direction.EAST },
        { type: "SCRAMBLER", pos: { x: 1, y: 1 } },
      ],
    };
    const { finalState, snapshots } = executeTurn(
      battleWithLegacy as any,
      { p1: [{ id: "c1", type: CommandType.STAY }] },
      true
    );
    expect(finalState.playerRobot.position).toEqual({ x: 1, y: 1 });
    expect(finalState.playerRobot.facing).toBe(Direction.NORTH);
    expect(finalState.hazards).toEqual([]);
    expect(snapshots.some((snapshot) => snapshot.phase === "GLOBAL_TURN_END")).toBe(false);
  });

  it("still resolves instant rotators on move", () => {
    const battleWithRotator = {
      ...mockBattle,
      hazards: [{ type: "INSTANT_ROTATOR_CW", pos: { x: 1, y: 0 } }],
    };
    const { finalState } = executeTurn(
      battleWithRotator as any,
      { p1: [{ id: "c1", type: CommandType.MOVE_FORWARD }] },
      true
    );
    expect(finalState.playerRobot.position).toEqual({ x: 1, y: 0 });
    expect(finalState.playerRobot.facing).toBe(Direction.EAST);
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

  it("pulls in the register-end phase, at most once per turn", () => {
    const battleWithMagnet = {
      ...mockBattle,
      hazards: [{ type: "MAGNET", pos: { x: 2, y: 1 } }],
    };
    // Starts adjacent facing north: the first MOVE leaves to (1,0),
    // still diagonally adjacent, so the magnet pulls in that
    // register's end phase. The robot then walks north twice; the
    // first step is still adjacent to the magnet but the once-per-
    // turn pull is spent, so it escapes instead of sticking.
    const { finalState, snapshots } = executeTurn(
      battleWithMagnet as any,
      {
        p1: Array.from({ length: 3 }, (_, i) => ({
          id: `m${i}`,
          type: CommandType.MOVE_FORWARD,
        })),
      },
      true
    );
    const pulls = snapshots.filter((snapshot) => snapshot.reason.startsWith("Magnet Pull:"));
    expect(pulls).toHaveLength(1);
    expect(pulls[0]?.phase).toBe("AFTER_REGISTER");
    expect(pulls[0]?.commandIndex).toBe(0);
    expect(pulls[0]?.effect).toMatchObject({
      kind: "MAGNET",
      robotId: "p1",
      from: { x: 1, y: 0 },
      to: { x: 2, y: 1 },
    });
    // Pull to (2,1), then north to (2,0), then blocked at the edge
    // facing north from (2,0) stays put. No second pull.
    expect(finalState.playerRobot.position).toEqual({ x: 2, y: 0 });
  });

  it("pulls a robot that becomes adjacent mid-turn, then lets it leave", () => {
    const battleWithMagnet = {
      ...mockBattle,
      playerRobot: { ...mockBattle.playerRobot, position: { x: 1, y: 5 }, facing: Direction.NORTH },
      hazards: [{ type: "MAGNET", pos: { x: 2, y: 2 } }],
    };
    // (1,5) north: (1,4), (1,3) diagonally adjacent -> pulled to
    // (2,2) at that register's end; remaining moves north escape to (2,0)
    // and the spent pull does not drag it back.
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
    const pulls = snapshots.filter((snapshot) => snapshot.reason.startsWith("Magnet Pull:"));
    expect(pulls).toHaveLength(1);
    expect(pulls[0]?.commandIndex).toBe(1);
    expect(finalState.playerRobot.position).toEqual({ x: 2, y: 0 });
  });

  it("does not spend the once-per-turn pull while the magnet tile is occupied", () => {
    const battleWithMagnet = {
      ...mockBattle,
      enemies: [
        {
          id: "p2",
          name: "Beta",
          team: Team.ENEMY,
          position: { x: 2, y: 1 },
          facing: Direction.EAST,
          coins: 0,
          color: "red",
        },
      ],
      hazards: [{ type: "MAGNET", pos: { x: 2, y: 1 } }],
    };
    // Register 1: p1 stays adjacent while p2 stays on the
    // magnet, so the end phase is blocked and p1's pull is
    // not spent. Register 2: p2 steps east off, p1 stays,
    // and the end phase pulls p1 (leftmost in board order).
    const { finalState, snapshots } = executeTurn(
      battleWithMagnet as any,
      {
        p1: [
          { id: "s1", type: CommandType.STAY },
          { id: "s2", type: CommandType.STAY },
        ],
        p2: [
          { id: "s3", type: CommandType.STAY },
          { id: "m1", type: CommandType.MOVE_FORWARD },
        ],
      },
      true
    );
    const pulls = snapshots.filter((snapshot) => snapshot.reason.startsWith("Magnet Pull:"));
    expect(pulls).toHaveLength(1);
    expect(pulls[0]?.activePlayerId).toBe("p1");
    expect(finalState.playerRobot.position).toEqual({ x: 2, y: 1 });
  });
});
