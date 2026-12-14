import { beforeEach, describe, expect, it, vi } from "vitest";
import { executeTurn } from "./game/rules";
import { executeMultiplayerTurn, processTurnExecution } from "../netlify/functions/gameEngine";

vi.mock("./game/rules", () => ({
  executeTurn: vi.fn(),
}));

describe("multiplayer execution replay status", () => {
  beforeEach(() => {
    vi.mocked(executeTurn).mockReset();
  });

  it("marks each replay frame from the coins held in that frame", async () => {
    const initialRobots = [
      { id: "1", name: "Pilot", coins: 0 },
      { id: "2", name: "Bot", coins: 0 },
    ];
    const belowTargetRobots = [
      { id: "1", name: "Pilot", coins: 1 },
      { id: "2", name: "Bot", coins: 0 },
    ];
    const winningRobots = [
      { id: "1", name: "Pilot", coins: 2 },
      { id: "2", name: "Bot", coins: 0 },
    ];
    vi.mocked(executeTurn).mockReturnValue({
      finalState: {
        playerRobot: { id: "1", coins: 2 },
        enemies: [{ id: "2", coins: 0 }],
        coins: [],
        hazards: [],
      } as any,
      snapshots: [
        { robots: belowTargetRobots, reason: "MOVE" } as any,
        { robots: winningRobots, reason: "COIN" } as any,
      ],
    } as any);

    const result = await executeMultiplayerTurn(
      {
        currentTurn: 1,
        settings: JSON.stringify({ coinsToWin: 2, coins: [], hazards: [], walls: [] }),
      },
      [
        { id: 1, team: "PLAYER_1", robotState: JSON.stringify({ ...initialRobots[0], position: {}, facing: 0 }) },
        { id: 2, team: "BOT_1", robotState: JSON.stringify({ ...initialRobots[1], position: {}, facing: 0 }) },
      ],
      []
    );

    expect(result.gameStatus).toBe("completed");
    expect(result.executionLog.map((frame: any) => frame.gameStatus)).toEqual([
      "active",
      "active",
      "completed",
    ]);
  });
});

describe("processTurnExecution on the neon-http driver", () => {
  const game = {
    gameId: 7,
    currentTurn: 3,
    status: "active",
    settings: JSON.stringify({ coinsToWin: 10, coins: [], hazards: [], walls: [] }),
  };
  const players = [
    { id: 1, userId: "u1", team: "PLAYER_1", robotState: JSON.stringify({ id: "1", name: "Pilot", coins: 0, position: { x: 0, y: 0 }, facing: 0 }) },
    { id: 2, userId: "u2", team: "PLAYER_2", robotState: JSON.stringify({ id: "2", name: "Rival", coins: 0, position: { x: 1, y: 1 }, facing: 2 }) },
  ];
  const moves = [
    { playerId: 1, moves: JSON.stringify([{ type: "MOVE" }]), lockedAt: new Date("2026-12-14T10:00:00Z") },
    { playerId: 2, moves: JSON.stringify([{ type: "WAIT" }]), lockedAt: new Date("2026-12-14T10:01:00Z") },
  ];

  // Minimal stand-in for the drizzle neon-http client: transaction() throws
  // exactly like the real driver, batch() records its queries.
  function makeDb(batchResults: any[], latestGame: any = game) {
    const chain = (kind: string, table?: any): any => {
      const q: any = { kind, table };
      q.from = vi.fn(() => q);
      q.where = vi.fn(() => q);
      q.set = vi.fn(() => q);
      q.values = vi.fn(() => q);
      q.select = vi.fn(() => q);
      q.returning = vi.fn(() => q);
      q.limit = vi.fn(async () => [latestGame]);
      return q;
    };
    return {
      transaction: vi.fn(() => {
        throw new Error("No transactions support in neon-http driver");
      }),
      select: vi.fn(() => chain("select")),
      update: vi.fn((table: any) => chain("update", table)),
      insert: vi.fn((table: any) => chain("insert", table)),
      execute: vi.fn((query: any) => ({ kind: "execute", query })),
      batch: vi.fn(async (_queries: any[]) => batchResults),
    };
  }

  beforeEach(() => {
    vi.mocked(executeTurn).mockReset();
    vi.mocked(executeTurn).mockReturnValue({
      finalState: {
        playerRobot: { id: "1", name: "Pilot", coins: 0, position: { x: 0, y: 1 }, facing: 0 },
        enemies: [{ id: "2", name: "Rival", coins: 0, position: { x: 1, y: 1 }, facing: 2 }],
        coins: [],
        hazards: [],
      } as any,
      snapshots: [],
    } as any);
  });

  it("executes the turn via one atomic batch instead of db.transaction", async () => {
    const db = makeDb([[{ updatedId: 7 }], [], [], []]);

    const executed = await processTurnExecution(db as any, 7, 3, players, moves);

    expect(executed).toBe(true);
    expect(db.transaction).not.toHaveBeenCalled();
    expect(db.batch).toHaveBeenCalledTimes(1);
    // Claim update + one robot update per player + turn result insert.
    expect(db.batch.mock.calls[0][0]).toHaveLength(players.length + 2);
  });

  it("returns false when another executor already claimed the turn", async () => {
    const db = makeDb([[], [], [], []]);

    const executed = await processTurnExecution(db as any, 7, 3, players, moves);

    expect(executed).toBe(false);
    expect(db.batch).toHaveBeenCalledTimes(1);
  });

  it("skips execution when the turn was already processed", async () => {
    const db = makeDb([], { ...game, currentTurn: 4 });

    const executed = await processTurnExecution(db as any, 7, 3, players, moves);

    expect(executed).toBe(false);
    expect(db.batch).not.toHaveBeenCalled();
  });
});
