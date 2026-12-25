import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGamePlayback } from "./useGamePlayback";

const robot = (coins = 0) => ({
  id: "p1", name: "Alpha", position: { x: 0, y: 0 }, facing: 0, coins,
});
const battle = (coins = 0) => ({
  gridSize: 6, coinsToWin: 3, turnCount: 2, phase: "PROGRAMMING",
  playerRobot: robot(coins), enemies: [], walls: [], coins: [],
  hazards: [{ type: "SHOCK", pos: { x: 0, y: 5 } }],
}) as any;
const snapshot = (coins = 0) => ({
  reason: "Move", commandType: "MOVE_FORWARD", activePlayerId: "p1",
  commandIndex: 0, robots: [robot(coins)], coins: [], bullets: [], mines: [],
  hazards: [{ type: "SHOCK", pos: { x: 3, y: 3 } }],
  walls: [{ x: 4, y: 4 }],
});

describe("useGamePlayback final replay and lightning", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("reveals rerolled lightning at execution opening and ignores auto-skip on the final turn", async () => {
    localStorage.setItem("always_skip_playback", "true");
    const onReplayComplete = vi.fn();
    const { result } = renderHook(() => useGamePlayback({
      currentViewTurn: -1,
      onCoinCollect: vi.fn(),
      onHazardEncounter: vi.fn(),
      onReplayComplete,
      isTest: true,
    }));
    let current = battle(2);
    const setBattle = vi.fn((next: any) => {
      current = typeof next === "function" ? next(current) : next;
    });

    let done!: Promise<void>;
    act(() => {
      done = result.current.playTurnExecution([snapshot(3)], battle(3), setBattle);
    });

    // Opening state already carries the new shock tile, before the
    // first move delay elapses, and auto-skip did not engage.
    expect(result.current.isSkipping).toBe(false);
    expect(current.hazards).toEqual([{ type: "SHOCK", pos: { x: 3, y: 3 } }]);
    expect(current.walls).toEqual([{ x: 4, y: 4 }]);
    expect(onReplayComplete).not.toHaveBeenCalled();

    await act(async () => { await vi.advanceTimersByTimeAsync(100); await done; });
    expect(onReplayComplete).toHaveBeenCalledOnce();
    expect(current.hazards).toEqual([{ type: "SHOCK", pos: { x: 3, y: 3 } }]);
  });

  it("still auto-skips a non-final turn", async () => {
    localStorage.setItem("always_skip_playback", "true");
    const onReplayComplete = vi.fn();
    const { result } = renderHook(() => useGamePlayback({
      currentViewTurn: -1,
      onCoinCollect: vi.fn(),
      onHazardEncounter: vi.fn(),
      onReplayComplete,
      isTest: true,
    }));
    let current = battle(0);
    const setBattle = (next: any) => {
      current = typeof next === "function" ? next(current) : next;
    };
    await act(async () => {
      await result.current.playTurnExecution([snapshot(1)], battle(1), setBattle);
    });
    expect(onReplayComplete).toHaveBeenCalledOnce();
  });
});
