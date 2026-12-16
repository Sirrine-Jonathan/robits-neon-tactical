import { describe, it, expect, vi } from "vitest";
import { executeTurn } from "../rules";
import { Team, Direction, CommandType } from "../../types";
import { executeMultiplayerTurn } from "../../../netlify/functions/gameEngine";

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

    const { finalState, snapshots } = executeTurn(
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

  it("collects a coin the robot is already occupying, even on STAY", () => {
    const battle = { ...mockBattle, coins: [{ x: 5, y: 5 }] };
    const { finalState } = executeTurn(
      battle as any,
      { p1: [{ id: "c1", type: CommandType.STAY }] },
      true
    );
    expect(finalState.playerRobot.coins).toBe(1);
    expect(finalState.coins).toEqual([]);
  });

  it("handles rotations", () => {
    const moves = {
      p1: [{ id: "c1", type: CommandType.TURN_RIGHT }],
    };

    const { finalState } = executeTurn(
      mockBattle as any,
      moves,
      true
    );

    // NORTH (0) + 1 -> EAST (1)
    expect(finalState.playerRobot.facing).toBe(Direction.EAST);
  });

  it("interleaves each robot's command before executing the next command", () => {
    const battle = {
      ...mockBattle,
      playerRobot: { ...mockBattle.playerRobot, position: { x: 2, y: 5 }, facing: Direction.EAST },
      enemies: [{
        ...mockBattle.playerRobot,
        id: "e1",
        team: Team.ENEMY,
        position: { x: 5, y: 5 },
        facing: Direction.WEST,
      }],
    };
    const moves = {
      p1: [
        { id: "p1c1", type: CommandType.MOVE_FORWARD },
        { id: "p1c2", type: CommandType.MOVE_FORWARD },
      ],
      e1: [
        { id: "e1c1", type: CommandType.MOVE_FORWARD },
        { id: "e1c2", type: CommandType.MOVE_FORWARD },
      ],
    };

    const { finalState } = executeTurn(battle as any, moves, true, "INTERLEAVED");
    const { finalState: defaultState } = executeTurn(battle as any, moves, true);

    expect(finalState.playerRobot.position).toEqual({ x: 3, y: 5 });
    expect(finalState.enemies[0].position).toEqual({ x: 4, y: 5 });
    // Interleaved-only: default matches explicit INTERLEAVED.
    expect(defaultState.playerRobot.position).toEqual({ x: 3, y: 5 });
    expect(defaultState.enemies[0].position).toEqual({ x: 4, y: 5 });
  });

  it("uses interleaved sequencing for multiplayer turns", async () => {
    const players = [
      {
        id: 1,
        userId: "player-1",
        team: "PLAYER_1",
        robotState: JSON.stringify({
          name: "Alpha",
          position: { x: 2, y: 5 },
          facing: Direction.EAST,
          coins: 0,
          currentHp: 100,
          maxHp: 100,
          color: "blue",
          skipCommandFlag: false,
        }),
      },
      {
        id: 2,
        userId: "player-2",
        team: "PLAYER_2",
        robotState: JSON.stringify({
          name: "Beta",
          position: { x: 5, y: 5 },
          facing: Direction.WEST,
          coins: 0,
          currentHp: 100,
          maxHp: 100,
          color: "red",
          skipCommandFlag: false,
        }),
      },
    ];
    const moves = players.map((player) => ({
      playerId: player.id,
      lockedAt: new Date(player.id),
      moves: JSON.stringify([
        { id: `${player.id}-1`, type: CommandType.MOVE_FORWARD },
        { id: `${player.id}-2`, type: CommandType.MOVE_FORWARD },
      ]),
    }));

    const { updatedRobots } = await executeMultiplayerTurn({
      currentTurn: 1,
      settings: JSON.stringify({
        turnSequencing: "INTERLEAVED",
        gridSize: 12,
        coinsToWin: 10,
        walls: [],
        coins: [],
        hazards: [],
      }),
    }, players, moves);

    expect(updatedRobots[0].robotState.position).toEqual({ x: 3, y: 5 });
    expect(updatedRobots[1].robotState.position).toEqual({ x: 4, y: 5 });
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

    const { finalState } = executeTurn(
      battleWithCoin as any,
      moves,
      true
    );

    expect(finalState.playerRobot.coins).toBe(10);
  });
});
