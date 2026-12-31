// Refresh-during-playback recovery for local arcade games.
//
// Before playback starts we persist the locked programs, the
// execution log, and the final state. A reload mid-playback
// restores the last locked program and restarts playback from
// the beginning instead of landing on a half-executed snapshot
// with no program and no way to finish the turn. After playback
// completes the record flips to "completed" so a later refresh
// still shows the previous turn's locked program in the
// registers without replaying it.

export interface PendingPlayback {
  version: 1;
  status: "pending" | "completed";
  /** Turn that was locked and executed. */
  turnCount: number;
  /** Turn count of the final state (turnCount + 1 normally). */
  finalTurnCount: number;
  executionLog: any[];
  finalState: any;
  lastProgrammedMoves: Record<string, any>;
}

export function serializePendingPlayback(record: PendingPlayback): string {
  return JSON.stringify(record);
}

export function parsePendingPlayback(raw: string | null): PendingPlayback | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed?.version !== 1 ||
      (parsed.status !== "pending" && parsed.status !== "completed") ||
      typeof parsed.turnCount !== "number" ||
      typeof parsed.finalTurnCount !== "number" ||
      !Array.isArray(parsed.executionLog) ||
      !parsed.finalState?.playerRobot ||
      typeof parsed.lastProgrammedMoves !== "object" ||
      parsed.lastProgrammedMoves === null
    ) {
      return null;
    }
    return parsed as PendingPlayback;
  } catch {
    return null;
  }
}

/**
 * Decide what a restored record means for the battle that was
 * loaded from storage:
 * - "replay": playback was interrupted; restart it.
 * - "restore-moves": playback finished; only the previous
 *   locked program needs restoring for the registers.
 * - "ignore": stale record from another game/turn.
 */
export function pendingPlaybackAction(
  record: PendingPlayback | null,
  battleTurnCount: number,
  battlePhase: string | undefined
): "replay" | "restore-moves" | "ignore" {
  if (!record) return "ignore";
  if (record.status === "pending") {
    // The saved battle is either the pre-playback turn, a
    // mid-playback snapshot of it (phase EXECUTION), or already
    // the final state if the last snapshot landed before reload.
    if (
      battleTurnCount === record.turnCount ||
      battleTurnCount === record.finalTurnCount
    ) {
      return "replay";
    }
    return "ignore";
  }
  if (battleTurnCount === record.finalTurnCount && battlePhase === "PROGRAMMING") {
    return "restore-moves";
  }
  return "ignore";
}
