import React, { useMemo, useState } from "react";

type Turn = { turnNumber: number; executionLog: any[]; movesData?: any[] };

/** Step through a finished game's recorded turns, snapshot by snapshot. */
export default function GamePlayback({ history, gridSize = 12 }: { history: Turn[]; gridSize?: number }) {
  const [turnIdx, setTurnIdx] = useState(0);
  const [snapIdx, setSnapIdx] = useState(0);
  const safeTurnIdx = Math.min(Math.max(turnIdx, 0), Math.max(0, history.length - 1));
  const turn = history[safeTurnIdx];
  const snapshots = turn?.executionLog || [];
  const snap = snapshots[Math.min(snapIdx, Math.max(0, snapshots.length - 1))];
  const narration = useMemo(() => {
    if (!snap) return "No playback recorded for this turn.";
    const robots = (snap.robots || []).map((r: any) =>
      `${r.name} at column ${r.position.x + 1}, row ${r.position.y + 1}, facing ${["North", "East", "South", "West"][r.facing]}, ${r.coins} coins${r.shieldActive ? ", shield up" : ""}${r.drainedSlots ? `, blast-drained ${r.drainedSlots}` : ""}`).join("; ");
    return `Turn ${turn?.turnNumber ?? safeTurnIdx + 1}, step ${snapIdx + 1} of ${snapshots.length}: ${String(snap.reason || "").replaceAll("_", " ")}. ${robots}. Coins on board: ${(snap.coins || []).length}.`;
  }, [snap, turn, snapIdx, snapshots.length]);

  if (!history.length) return <p className="text-slate-500 text-sm">No recorded turns to play back.</p>;

  const cellFor = (x: number, y: number) => {
    const robot = (snap?.robots || []).find((r: any) => r.position.x === x && r.position.y === y);
    if (robot) return { label: `${robot.name}, facing ${["North", "East", "South", "West"][robot.facing]}${robot.shieldActive ? ", shield up" : ""}`, text: robot.name?.[0] || "R" };
    if ((snap?.coins || []).some((c: any) => c.x === x && c.y === y)) return { label: "Coin", text: "●" };
    return { label: "Empty", text: "" };
  };

  return (
    <section aria-labelledby="playback-heading" className="space-y-3">
      <h2 id="playback-heading" className="text-sm font-black text-slate-300 uppercase tracking-widest">Playback</h2>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs text-slate-400 font-bold uppercase" htmlFor="playback-turn">Turn</label>
        <select id="playback-turn" value={safeTurnIdx}
          onChange={(e) => { setTurnIdx(parseInt(e.target.value)); setSnapIdx(0); }}
          className="bg-slate-800 text-cyan-300 border border-slate-700 rounded px-2 py-1 text-sm">
          {history.map((t, i) => <option key={t.turnNumber} value={i}>Turn {t.turnNumber}</option>)}
        </select>
        <button onClick={() => setSnapIdx((v) => Math.max(0, v - 1))} disabled={snapIdx === 0}
          className="px-3 py-1 rounded bg-slate-800 disabled:opacity-40 text-slate-200 text-xs font-bold uppercase">Previous step</button>
        <button onClick={() => setSnapIdx((v) => Math.min(snapshots.length - 1, v + 1))} disabled={snapIdx >= snapshots.length - 1}
          className="px-3 py-1 rounded bg-slate-800 disabled:opacity-40 text-slate-200 text-xs font-bold uppercase">Next step</button>
        <span className="text-xs text-slate-500">Step {snapshots.length ? snapIdx + 1 : 0} of {snapshots.length}</span>
      </div>
      <p role="status" aria-live="polite" className="text-sm text-slate-300">{narration}</p>
      <div role="grid" aria-label={`Board at turn ${turn?.turnNumber ?? safeTurnIdx + 1} step ${snapIdx + 1}`}
        className="grid gap-px bg-slate-800 border border-slate-700 rounded overflow-hidden max-w-md"
        style={{ gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))` }}>
        {Array.from({ length: gridSize * gridSize }).map((_, i) => {
          const x = i % gridSize, y = Math.floor(i / gridSize);
          const cell = cellFor(x, y);
          return (
            <div key={i} role="gridcell" aria-label={`Column ${x + 1}, row ${y + 1}: ${cell.label}`}
              className="aspect-square bg-slate-950 flex items-center justify-center text-[10px] font-black text-cyan-300">
              {cell.text}
            </div>
          );
        })}
      </div>
    </section>
  );
}
