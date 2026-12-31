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

  it("coin loss fires for mine/laser/bullet hits; magnet pull plays received coin", async () => {
    const onCoinCollect = vi.fn();
    const onCoinLoss = vi.fn();
    const { result } = renderHook(() => useGamePlayback({
      currentViewTurn: -1,
      onCoinCollect,
      onCoinLoss,
      onHazardEncounter: vi.fn(),
      onReplayComplete: vi.fn(),
      isTest: true,
    }));
    const hit = (kind: string, coins: number) => ({
      ...snapshot(coins),
      reason: "hit",
      effect: { kind, robotId: "e1", from: { x: 2, y: 0 }, tiles: [{ x: 0, y: 0 }], hitIds: ["p1"], blockedIds: [] },
    });
    const pull = {
      ...snapshot(4),
      reason: "Magnet Pull collected 1 adjacent coin",
      commandType: "CARD_MAGNET_PULL",
      effect: { kind: "COIN_PULL", robotId: "p1", from: { x: 0, y: 0 }, tiles: [{ x: 1, y: 1 }], hitIds: ["p1"], blockedIds: [] },
    };
    let current = battle(3);
    const setBattle = (next: any) => {
      current = typeof next === "function" ? next(current) : next;
    };
    let done!: Promise<void>;
    act(() => {
      done = result.current.playTurnExecution(
        [snapshot(3), hit("MINE", 2), hit("LASER", 1), hit("BULLET", 0), pull],
        battle(4), setBattle
      );
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); await done; });
    expect(onCoinLoss).toHaveBeenCalledTimes(3);
    expect(onCoinLoss).toHaveBeenCalledWith({ x: 0, y: 0 });
    expect(onCoinCollect).toHaveBeenCalledWith({ x: 0, y: 0 });
  });

  it("ignores a concurrent second playback (double lock cannot replay twice)", async () => {
    const onCoinCollect = vi.fn();
    const onReplayComplete = vi.fn();
    const { result } = renderHook(() => useGamePlayback({
      currentViewTurn: -1,
      onCoinCollect,
      onHazardEncounter: vi.fn(),
      onReplayComplete,
      isTest: true,
    }));
    const coinSnap = { ...snapshot(1), reason: "Collect coin", commandType: "COIN" };
    let current = battle(0);
    const setBattle = (next: any) => {
      current = typeof next === "function" ? next(current) : next;
    };
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.playTurnExecution([coinSnap], battle(1), setBattle);
      second = result.current.playTurnExecution([coinSnap], battle(1), setBattle);
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(500); await Promise.all([first, second]); });
    expect(onCoinCollect).toHaveBeenCalledOnce();
    expect(onReplayComplete).toHaveBeenCalledOnce();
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
