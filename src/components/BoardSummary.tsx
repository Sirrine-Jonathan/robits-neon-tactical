import React from "react";
import { cardLabel, cleanHand, normalizeCardHandSize } from "../game/cards";
import { coinLabel } from "../game/utils";

const DIRS = ["North", "East", "South", "West"];
const at = (p: any) => `column ${p.x + 1}, row ${p.y + 1}`;

/**
 * Full board state as structured text, so a screen-reader player can
 * perceive everything sighted players see: robots, facing, coins,
 * hazards, walls, scores. Visible to everyone (useful on small
 * screens too), not hidden from sighted users.
 */
export default function BoardSummary({ battle, visuallyHidden = false }: { battle: any; visuallyHidden?: boolean }) {
  const robots = [battle.playerRobot, ...(battle.enemies ?? [])].filter(Boolean);
  // Match the board: system shocks are hidden while programming
  // turn 1 (they reroll after lock-in, so positions mean nothing).
  const visibleHazards = (battle.hazards ?? []).filter(
    (h: any) => !(
      battle.turnCount === 1 &&
      (battle.phase === "PROGRAMMING" || battle.phase === "WAITING") &&
      battle.lightningReroll !== false &&
      !battle.isTest &&
      h.type === "SHOCK"
    )
  );
  const content = (
      <div className={visuallyHidden ? undefined : "mt-2 space-y-2 text-sm text-slate-300"}>
        <p>
          {battle.gridSize} by {battle.gridSize} arena. Turn {battle.turnCount}.{" "}
          First to {battle.coinsToWin} coins wins. Constant moves: Left,
          Forward, Right, Stay. Backward, Shoot, Shield, Blast,
          Mine, and Laser are cards.
          {normalizeCardHandSize(battle.cardHandSize) > 0
            ? ` Cards: private hand of ${normalizeCardHandSize(battle.cardHandSize)}. Your hand: ${cleanHand(battle.playerRobot.cardHand, battle.enabledCards).map((c: any) => cardLabel(c.type)).join(", ") || "empty"}. Play any number, each taking one of your register slots, and/or trash one.`
            : " Cards are off in this game."}
        </p>
        <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Robits</h3>
        <ul className="space-y-1">
          {robots.map((r: any) => (
            <li key={r.id}>
              {r.id === battle.playerRobot.id ? "Your robit" : r.name}: {at(r.position)},
              facing {DIRS[r.facing]}, {coinLabel(r.coins)}
              {r.shieldActive ? ", shield up" : ""}
              {r.drainedSlots ? `, blast-drained ${r.drainedSlots} slot${r.drainedSlots > 1 ? "s" : ""} this turn` : ""}
              {normalizeCardHandSize(battle.cardHandSize) > 0 && r.id !== battle.playerRobot.id
                ? `, holding ${typeof r.cardCount === "number" ? r.cardCount : cleanHand(r.cardHand).length} cards`
                : ""}.
            </li>
          ))}
        </ul>
        <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Coins</h3>
        <p>{(battle.coins ?? []).length
          ? (battle.coins ?? []).map((c: any) => at(c)).join("; ") + "."
          : "No coins on the board."}</p>
        <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Mines and bullets</h3>
        <p>
          {(() => {
            const ownMines = (battle.mines ?? []).filter(
              (m: any) => m.ownerId === battle.playerRobot?.id
            );
            return ownMines.length
              ? "Your hidden mines at " + ownMines.map((m: any) => `${at(m.pos)} (${m.armed ? "armed" : "inactive until you leave"})`).join("; ") + ". Other robits' mines are hidden until they explode. "
              : "No mines of yours placed. Other robits' mines are hidden until they explode. ";
          })()}
          {(battle.bullets ?? []).length
            ? "Bullets in flight at " + battle.bullets.map((b: any) =>
                `${at(b.pos)} heading ${DIRS[b.direction]}`).join("; ") + "."
            : "No bullets in flight."}
        </p>
        <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Hazards</h3>
        <p>{visibleHazards.length
          ? visibleHazards.map((h: any) =>
              `${h.type === "SHOCK" ? "lightning" : String(h.type).replaceAll("_", " ").toLowerCase()} at ${at(h.pos)}${h.dir !== undefined ? ` pointing ${DIRS[h.dir]}` : ""}`).join("; ") + "."
          : "No hazards."}</p>
        {battle.walls?.length > 0 && (
          <>
            <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Walls</h3>
            <p>{battle.walls.map((w: any) => at(w)).join("; ")}.</p>
          </>
        )}
      </div>
  );
  if (visuallyHidden) {
    return (
      <section className="sr-only" aria-label="Board summary">
        <h2>Board summary</h2>
        {content}
      </section>
    );
  }
  return (
    <details className="bg-slate-900 border border-slate-800 rounded-lg p-3">
      <summary className="cursor-pointer text-xs font-black text-cyan-400 uppercase tracking-widest">
        Board summary (text)
      </summary>
      {content}
    </details>
  );
}
