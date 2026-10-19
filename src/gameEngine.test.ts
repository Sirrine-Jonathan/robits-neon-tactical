import { beforeEach, describe, expect, it, vi } from "vitest";
import { executeTurn } from "./game/rules";
import { executeMultiplayerTurn } from "../netlify/functions/gameEngine";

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
