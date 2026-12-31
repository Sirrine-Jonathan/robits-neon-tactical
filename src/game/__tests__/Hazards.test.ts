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

  it("pulls immediately after a command, at most once per turn", () => {
    const battleWithMagnet = {
      ...mockBattle,
      hazards: [{ type: "MAGNET", pos: { x: 2, y: 1 } }],
    };
    // Starts adjacent facing north: the first MOVE leaves to (1,0),
    // still diagonally adjacent, so the magnet pulls immediately
    // after that command. The robot then walks north twice; the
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
    const pulls = snapshots.filter((snapshot) => snapshot.reason === "Magnet Pull");
    expect(pulls).toHaveLength(1);
    expect(pulls[0]?.phase).toBe("AFTER_ROBOT_COMMAND");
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
    // (2,2) immediately; remaining moves north escape to (2,0)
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
    const pulls = snapshots.filter((snapshot) => snapshot.reason === "Magnet Pull");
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
          facing: Direction.NORTH,
          coins: 0,
          color: "red",
        },
      ],
      hazards: [{ type: "MAGNET", pos: { x: 2, y: 1 } }],
    };
    // p1 stays adjacent while p2 occupies the magnet, p2 moves
    // north off it, then p1's next command lets the magnet pull.
    const { finalState, snapshots } = executeTurn(
      battleWithMagnet as any,
      {
        p1: [
          { id: "s1", type: CommandType.STAY },
          { id: "s2", type: CommandType.STAY },
        ],
        p2: [{ id: "m1", type: CommandType.MOVE_FORWARD }],
      },
      true
    );
    const pulls = snapshots.filter((snapshot) => snapshot.reason === "Magnet Pull");
    expect(pulls).toHaveLength(1);
    expect(pulls[0]?.activePlayerId).toBe("p1");
    expect(finalState.playerRobot.position).toEqual({ x: 2, y: 1 });
  });

  it("starting the turn on a magnet makes that magnet unable to pull it back", () => {
    const battleWithMagnet = {
      ...mockBattle,
      playerRobot: {
        ...mockBattle.playerRobot,
        position: { x: 2, y: 2 },
        facing: Direction.NORTH,
      },
      hazards: [{ type: "MAGNET", pos: { x: 2, y: 2 } }],
    };
    const { finalState, snapshots } = executeTurn(
      battleWithMagnet as any,
      {
        p1: [
          { id: "m1", type: CommandType.MOVE_FORWARD },
          { id: "m2", type: CommandType.MOVE_FORWARD },
        ],
      },
      true
    );
    expect(
      snapshots.filter((snapshot) => snapshot.effect?.kind === "MAGNET")
    ).toHaveLength(0);
    expect(
      snapshots.filter((snapshot) =>
        snapshot.reason.includes("landed on or started the turn on")
      )
    ).toHaveLength(1);
    expect(finalState.playerRobot.position).toEqual({ x: 2, y: 0 });
  });

  it("landing on a magnet makes that magnet unable to pull it back", () => {
    const battleWithMagnet = {
      ...mockBattle,
      playerRobot: {
        ...mockBattle.playerRobot,
        position: { x: 2, y: 4 },
        facing: Direction.NORTH,
      },
      hazards: [
        { type: "CONVEYOR", pos: { x: 2, y: 4 }, dir: Direction.NORTH },
        { type: "MAGNET", pos: { x: 2, y: 2 } },
      ],
    };
    // Stay rides the belt to (2,3) after the register, forward
    // lands on the magnet, and the next forward leaves to (2,1)
    // without that magnet dragging the robit back.
    const { finalState, snapshots } = executeTurn(
      battleWithMagnet as any,
      {
        p1: [
          { id: "s1", type: CommandType.STAY },
          { id: "m1", type: CommandType.MOVE_FORWARD },
          { id: "m2", type: CommandType.MOVE_FORWARD },
        ],
      },
      true
    );
    expect(
      snapshots.filter((snapshot) => snapshot.effect?.kind === "MAGNET")
    ).toHaveLength(0);
    expect(finalState.playerRobot.position).toEqual({ x: 2, y: 1 });
  });

  it("a warp landing on a magnet grants immunity to that magnet", () => {
    const battleWithMagnet = {
      ...mockBattle,
      playerRobot: {
        ...mockBattle.playerRobot,
        position: { x: 1, y: 1 },
        facing: Direction.EAST,
      },
      hazards: [
        { type: "WARP", pos: { x: 2, y: 1 }, targetPos: { x: 5, y: 5 } },
        { type: "WARP", pos: { x: 5, y: 5 }, targetPos: { x: 2, y: 1 } },
        { type: "MAGNET", pos: { x: 5, y: 5 } },
      ],
    };
    const { finalState, snapshots } = executeTurn(
      battleWithMagnet as any,
      {
        p1: [
          { id: "m1", type: CommandType.MOVE_FORWARD },
          { id: "m2", type: CommandType.MOVE_FORWARD },
        ],
      },
      true
    );
    expect(
      snapshots.filter((snapshot) => snapshot.effect?.kind === "MAGNET")
    ).toHaveLength(0);
    expect(finalState.playerRobot.position).toEqual({ x: 6, y: 5 });
  });

  it("sliding across a magnet tile on oil still counts as landing on it", () => {
    const battleWithMagnet = {
      ...mockBattle,
      playerRobot: {
        ...mockBattle.playerRobot,
        position: { x: 1, y: 2 },
        facing: Direction.EAST,
      },
      hazards: [
        { type: "MAGNET", pos: { x: 2, y: 2 } },
        { type: "SLICK", pos: { x: 2, y: 2 } },
      ],
    };
    const { finalState, snapshots } = executeTurn(
      battleWithMagnet as any,
      {
        p1: [
          { id: "m1", type: CommandType.MOVE_FORWARD },
          { id: "s1", type: CommandType.STAY },
        ],
      },
      true
    );
    expect(
      snapshots.filter((snapshot) => snapshot.effect?.kind === "MAGNET")
    ).toHaveLength(0);
    expect(finalState.playerRobot.position).toEqual({ x: 3, y: 2 });
  });

  it("immunity is per magnet: another magnet can still pull", () => {
    const battleWithMagnets = {
      ...mockBattle,
      playerRobot: {
        ...mockBattle.playerRobot,
        position: { x: 2, y: 0 },
        facing: Direction.SOUTH,
      },
      hazards: [
        { type: "MAGNET", pos: { x: 2, y: 0 } },
        { type: "MAGNET", pos: { x: 2, y: 2 } },
      ],
    };
    // Moving south to (2,1) is adjacent to both magnets. The
    // starting magnet is immune for this robit, so the sweep
    // continues to the second magnet, which pulls it to (2,2).
    const { finalState, snapshots } = executeTurn(
      battleWithMagnets as any,
      { p1: [{ id: "m1", type: CommandType.MOVE_FORWARD }] },
      true
    );
    const pulls = snapshots.filter(
      (snapshot) => snapshot.effect?.kind === "MAGNET"
    );
    expect(pulls).toHaveLength(1);
    expect(pulls[0]?.effect).toMatchObject({ to: { x: 2, y: 2 } });
    expect(finalState.playerRobot.position).toEqual({ x: 2, y: 2 });
  });
});
