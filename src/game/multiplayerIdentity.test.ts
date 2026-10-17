import { describe, expect, it } from "vitest";
import { executeMultiplayerTurn } from "../../netlify/functions/gameEngine";
import { CommandType, Team } from "../types";

const makePlayer = (id: number, userId: string | null, name: string, role: string) => ({
  id, userId, team: role,
  robotState: JSON.stringify({
    id: "0", dbId: 0, userId: "stale-user", name, role: "stale-role",
    team: Team.PLAYER, position: { x: id, y: 2 }, facing: 0,
    coins: 0, currentHp: 3, maxHp: 3, color: "cyan", skipCommandFlag: false, shape: "tank", symbol: "⚡",
  }),
});

describe("multiplayer identity in execution and replay", () => {
  it.each(["SEQUENTIAL", "INTERLEAVED"])("uses row IDs and roles through %s commands and snapshots", async (turnSequencing) => {
    const players = [
      makePlayer(1, "fixture-user-a", "Alice", "PLAYER_1"),
      makePlayer(2, "fixture-user-b", "Bob", "PLAYER_2"),
      makePlayer(3, null, "Unknown", "BOT"),
    ];
    const result = await executeMultiplayerTurn({
      settings: JSON.stringify({ walls: [], hazards: [], coins: [], gridSize: 10, coinsToWin: 10, isTest: true, turnSequencing }),
      currentTurn: 1,
    }, players, players.map((player, index) => ({
      playerId: player.id,
      lockedAt: new Date(1000 + index).toISOString(),
      moves: JSON.stringify([{ type: CommandType.TURN_RIGHT }]),
    })));

    expect(result.updatedRobots.map((row) => row.dbId)).toEqual([1, 2, 3]);
    expect(result.updatedRobots.map((row) => row.robotState.facing)).toEqual([1, 1, 1]);
    for (const snapshot of result.executionLog) {
      expect(snapshot.robots.map((robot: any) => robot.id)).toEqual(["1", "2", "3"]);
      expect(snapshot.robots.map((robot: any) => robot.dbId)).toEqual([1, 2, 3]);
      expect(snapshot.robots.map((robot: any) => robot.shape)).toEqual(["tank", "tank", "tank"]);
      expect(snapshot.robots.map((robot: any) => robot.symbol)).toEqual(["⚡", "⚡", "⚡"]);
      expect(snapshot.robots.map((robot: any) => robot.role)).toEqual(["PLAYER_1", "PLAYER_2", "BOT"]);
      expect(snapshot.robots.map((robot: any) => robot.userId)).toEqual(["fixture-user-a", "fixture-user-b", undefined]);
      expect(snapshot.robots.map((robot: any) => robot.name)).toEqual(["Alice", "Bob", "Unknown"]);
    }
    expect(result.executionLog.filter((snapshot: any) => snapshot.commandType === CommandType.TURN_RIGHT)
      .map((snapshot: any) => snapshot.activePlayerId)).toEqual(["1", "2", "3"]);
    for (const row of result.updatedRobots) {
      expect(row.robotState.shape).toBe("tank");
      expect(row.robotState.symbol).toBe("⚡");
      expect(row.robotState).not.toHaveProperty("dbId");
      expect(row.robotState).not.toHaveProperty("userId");
      expect(row.robotState.role).toBe(players[row.dbId - 1].team);
    }
  });
  it.each([
    ["Unknown", "Unknown"],
    ["", "Robot 7"],
    [undefined, "Robot 7"],
  ])("preserves a human name %s and only fills absent names", async (name, expected) => {
    const player = makePlayer(7, "human-uuid", "ignored", "PLAYER_1");
    const state = JSON.parse(player.robotState);
    state.name = name;
    player.robotState = JSON.stringify(state);
    const result = await executeMultiplayerTurn({
      settings: JSON.stringify({ walls: [], hazards: [], coins: [], gridSize: 10, isTest: true }),
      currentTurn: 1,
    }, [player], []);
    expect(result.updatedRobots[0].robotState.name).toBe(expected);
    expect(result.updatedRobots[0].robotState.role).toBe("PLAYER_1");
    for (const snapshot of result.executionLog) {
      expect(snapshot.robots[0].name).toBe(expected);
      expect(snapshot.robots[0].userId).toBe("human-uuid");
    }
  });

});
