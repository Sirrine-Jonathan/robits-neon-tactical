import React, { useEffect, useMemo, useRef, useState } from "react";
import { track, trackOncePerPageLoad } from "../analytics";
import { BoardGrid } from "./game/GameBoard";
import { BattleState, Direction, RobotState, Team } from "../types";
import { accumulateActiveTiles } from "../game/activeTiles";
import { coinLabel } from "../game/utils";

type Turn = { turnNumber: number; executionLog: any[]; movesData?: any[] };

const FACING = ["North", "East", "South", "West"];

/**
 * Step through a finished game's recorded turns, snapshot by
 * snapshot. Rendering goes through BoardGrid, the same renderer as
 * live play, so playback shows the real bots, hazards, walls,
 * spawners, bullets, your own mines, effects, colors, and facing instead of
 * a letter-grid approximation.
 *
 * `board` is the game's final BattleState when available. It
 * supplies identity/visual fields snapshots may not carry (avatar,
 * pattern, shape) and, for history recorded before snapshots
 * included walls/hazards, the board layout as a fallback. Snapshot
 * walls/hazards win when present, since spawner timing changes.
 */
export default function GamePlayback({
  history,
  gridSize = 12,
  board,
}: {
  history: Turn[];
  gridSize?: number;
  board?: Partial<BattleState> | null;
}) {
  const [turnIdx, setTurnIdx] = useState(0);
  const playbackStartedRef = useRef(false);
  useEffect(() => {
    if (playbackStartedRef.current || !history.length) return;
    playbackStartedRef.current = true;
    track("playback_started", { mode: "completed_match", turns_recorded: history.length, spectator: !board?.playerRobot });
  }, [history.length, board?.playerRobot]);
  const [snapIdx, setSnapIdx] = useState(0);
  const safeTurnIdx = Math.min(Math.max(turnIdx, 0), Math.max(0, history.length - 1));
  const turn = history[safeTurnIdx];
  const snapshots = turn?.executionLog || [];
  const safeSnapIdx = Math.min(Math.max(snapIdx, 0), Math.max(0, snapshots.length - 1));
  const snap = snapshots[safeSnapIdx];

  const battle = useMemo<BattleState | null>(() => {
    if (!snap?.robots?.length) return null;
    const templateRobots = board?.playerRobot ? [board.playerRobot, ...(board.enemies ?? [])] : [];
    const templateById = new Map(templateRobots.map((r) => [String(r.id), r]));
    const templateByName = new Map(templateRobots.map((r) => [r.name, r]));
    const robots: RobotState[] = snap.robots.map((r: any) => {
      const template = templateById.get(String(r.id)) ?? templateByName.get(r.name);
      return {
        ...template,
        ...r,
        id: String(r.id),
        name: r.name || template?.name || "Robit",
        team: template?.team ?? r.team ?? Team.PLAYER,
        position: { ...r.position },
        facing: r.facing ?? template?.facing ?? Direction.NORTH,
        coins: r.coins ?? 0,
        color: r.color || template?.color || "cyan",
        maxHp: r.maxHp ?? template?.maxHp ?? 10,
        currentHp: r.currentHp ?? template?.currentHp ?? 10,
        skipCommandFlag: r.skipCommandFlag ?? false,
        // Identity/visual fields always come from the game roster
        // when known; older snapshots stripped them.
        avatarUrl: template?.avatarUrl ?? r.avatarUrl ?? null,
        patternScale: template?.patternScale ?? r.patternScale ?? null,
        patternBg: template?.patternBg ?? r.patternBg ?? null,
        patternFg: template?.patternFg ?? r.patternFg ?? null,
        patternPreset: template?.patternPreset ?? r.patternPreset ?? null,
        robotShape: template?.robotShape ?? r.robotShape ?? null,
      };
    });
    const playerRobot =
      robots.find((r) => board?.playerRobot && String(r.id) === String(board.playerRobot.id)) ?? robots[0];
    // Team is a viewer-relative rendering role, not recorded truth:
    // assign it deterministically from the selected player robot so
    // spectator snapshots without a team field cannot mark everyone
    // as Team.PLAYER.
    for (const r of robots) r.team = r === playerRobot ? Team.PLAYER : Team.ENEMY;
    return {
      gridSize: board?.gridSize || gridSize,
      coinsToWin: board?.coinsToWin || 10,
      turn: Team.PLAYER,
      phase: "EXECUTION",
      isThinking: false,
      playerRobot,
      enemies: robots.filter((r) => r !== playerRobot),
      walls: snap.walls ?? board?.walls ?? [],
      coins: snap.coins ?? [],
      hazards: snap.hazards ?? board?.hazards ?? [],
      turnCount: turn?.turnNumber ?? safeTurnIdx + 1,
      turnSequencing: board?.turnSequencing ?? "INTERLEAVED",
      specialMoves: board?.specialMoves,
      activeEffect: snap.effect
        ? { ...snap.effect, snapshotIndex: `${safeTurnIdx}-${safeSnapIdx}` }
        : null,
      bullets: snap.bullets ?? [],
      mines: snap.mines ?? [],
      activeTiles: accumulateActiveTiles(snapshots, safeSnapIdx),
    };
  }, [snap, board, gridSize, turn, safeTurnIdx, safeSnapIdx]);

  const narration = useMemo(() => {
    if (!snap) return "No playback recorded for this turn.";
    const robots = (snap.robots || []).map((r: any) =>
      `${r.name} at column ${r.position.x + 1}, row ${r.position.y + 1}, facing ${FACING[r.facing]}, ${coinLabel(r.coins)}${r.shieldActive ? ", shield up" : ""}${r.drainedSlots ? `, blast-drained ${r.drainedSlots}` : ""}`).join("; ");
    const extras = [
      (snap.bullets || []).length ? `Bullets: ${snap.bullets.length}.` : "",
      (() => {
        const own = (snap.mines || []).filter(
          (m: any) => board?.playerRobot && String(m.ownerId) === String(board.playerRobot.id)
        );
        return own.length
          ? `Your visible mines: ${own.length}. Other mines stay hidden until they explode.`
          : "";
      })(),
      snap.effect ? `Effect: ${String(snap.effect.kind).toLowerCase()}.` : "",
    ].filter(Boolean).join(" ");
    return `Turn ${turn?.turnNumber ?? safeTurnIdx + 1}, step ${safeSnapIdx + 1} of ${snapshots.length}: ${String(snap.reason || "").replaceAll("_", " ")}. ${robots}. Coins on board: ${(snap.coins || []).length}.${extras ? ` ${extras}` : ""}`;
  }, [snap, board, turn, safeTurnIdx, safeSnapIdx, snapshots.length]);

  if (!history.length) return <p className="text-slate-500 text-sm">No recorded turns to play back.</p>;

  const robotVisualDegrees = Object.fromEntries(
    (battle ? [battle.playerRobot, ...battle.enemies] : []).map((r) => [r.id, r.facing * 90])
  );

  return (
    <section aria-labelledby="playback-heading" className="space-y-3">
      <h2 id="playback-heading" className="text-sm font-black text-slate-300 uppercase tracking-widest">Playback</h2>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs text-slate-400 font-bold uppercase" htmlFor="playback-turn">Turn</label>
        <select id="playback-turn" value={safeTurnIdx}
          onChange={(e) => { trackOncePerPageLoad("playback-turn-select", "playback_started", { mode: "completed_match", action: "select_turn" }); setTurnIdx(parseInt(e.target.value)); setSnapIdx(0); }}
          className="bg-slate-800 text-cyan-300 border border-slate-700 rounded px-2 py-1 text-sm">
          {history.map((t, i) => <option key={t.turnNumber} value={i}>Turn {t.turnNumber}</option>)}
        </select>
        <button onClick={() => setSnapIdx((v) => Math.max(0, v - 1))} disabled={safeSnapIdx === 0}
          className="px-3 py-1 rounded bg-slate-800 disabled:opacity-40 text-slate-200 text-xs font-bold uppercase">Previous step</button>
        <button onClick={() => setSnapIdx((v) => Math.min(snapshots.length - 1, v + 1))} disabled={safeSnapIdx >= snapshots.length - 1}
          className="px-3 py-1 rounded bg-slate-800 disabled:opacity-40 text-slate-200 text-xs font-bold uppercase">Next step</button>
        <span className="text-xs text-slate-500">Step {snapshots.length ? safeSnapIdx + 1 : 0} of {snapshots.length}</span>
      </div>
      <p role="status" aria-live="polite" className="text-sm text-slate-300">{narration}</p>
      {battle ? (
        <BoardGrid
          battle={battle}
          robotVisualDegrees={robotVisualDegrees}
          isViewerPlayer={!!board?.playerRobot}
          ariaLabel={`Playback board at turn ${turn?.turnNumber ?? safeTurnIdx + 1} step ${safeSnapIdx + 1}. Use arrow keys to move between tiles, Enter to select a tile.`}
          className="relative grid gap-0.5 w-full max-w-md aspect-square mx-auto"
        />
      ) : (
        <p className="text-slate-500 text-sm">No playback recorded for this turn.</p>
      )}
    </section>
  );
}
