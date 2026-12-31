import { describe, expect, it } from "vitest";
import {
  parsePendingPlayback,
  pendingPlaybackAction,
  serializePendingPlayback,
  type PendingPlayback,
} from "./pendingPlayback";

const record = (status: "pending" | "completed"): PendingPlayback => ({
  version: 1,
  status,
  turnCount: 3,
  finalTurnCount: 4,
  executionLog: [{ reason: "Move" }],
  finalState: { playerRobot: { id: "p1" }, turnCount: 4 },
  lastProgrammedMoves: { p1: { commands: [{ id: "a", type: "MOVE_FORWARD" }] } },
});

describe("pending playback recovery", () => {
  it("round-trips and rejects corrupt records", () => {
    expect(parsePendingPlayback(serializePendingPlayback(record("pending")))).toEqual(record("pending"));
    expect(parsePendingPlayback(null)).toBeNull();
    expect(parsePendingPlayback("{nope")).toBeNull();
    expect(parsePendingPlayback(JSON.stringify({ version: 2 }))).toBeNull();
  });

  it("replays when refresh interrupted playback", () => {
    expect(pendingPlaybackAction(record("pending"), 3, "EXECUTION")).toBe("replay");
    expect(pendingPlaybackAction(record("pending"), 3, "PROGRAMMING")).toBe("replay");
    expect(pendingPlaybackAction(record("pending"), 4, "PROGRAMMING")).toBe("replay");
  });

  it("restores only locked moves after completed playback", () => {
    expect(pendingPlaybackAction(record("completed"), 4, "PROGRAMMING")).toBe("restore-moves");
  });

  it("ignores stale records", () => {
    expect(pendingPlaybackAction(record("pending"), 9, "PROGRAMMING")).toBe("ignore");
    expect(pendingPlaybackAction(record("completed"), 9, "PROGRAMMING")).toBe("ignore");
    expect(pendingPlaybackAction(null, 3, "EXECUTION")).toBe("ignore");
  });
});
