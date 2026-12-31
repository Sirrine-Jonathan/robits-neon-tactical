import { Circle, RotateCcw, RotateCw, Crosshair, Shield, Bomb, Zap, CircleDot, ArrowLeftRight, ArrowUp, ArrowDown, createLucideIcon } from "lucide-react";

// Lucide "playing-cards-fan" (lucide.dev/icons/playing-cards-fan),
// added in a newer lucide-react than this repo pins; built with
// createLucideIcon from the official icon paths instead of a
// major-version upgrade.
export const PlayingCardsFan = createLucideIcon("playing-cards-fan", [
  ["path", { d: "M12.65 7.65a2 2 0 0 1 2.629-1.046l5.51 2.374a2 2 0 0 1 1.046 2.628l-3.957 9.184a2 2 0 0 1-2.628 1.046l-5.51-2.374a2 2 0 0 1-1.046-2.628z", key: "15jvxw" }],
  ["path", { d: "M18 7.777V4a2 2 0 0 0-2-2h-6a2 2 0 0 0-2 2v10a2 2 0 0 0 1.137 1.805", key: "y6hc3m" }],
  ["path", { d: "m8 4.389-4.364.809a2 2 0 0 0-1.602 2.33l1.822 9.833a2 2 0 0 0 2.331 1.602l2.542-.47", key: "t01ww5" }],
]);
import { CardIcon } from "./CardIcon";
import { CommandType } from "../types";
import { PLAYER_MAX_COMMANDS } from "../game/utils";
import { commandLimitFor } from "../game/specials";
import { CARD_OPTIONS, cardLabel, cleanHand, isCardCommand, normalizeCardHandSize } from "../game/cards";

export function commandLabel(type: string): string {
  if (isCardCommand(type)) return cardLabel(type);
  return type === CommandType.MOVE_FORWARD ? "Forward"
    : type === CommandType.MOVE_BACKWARD ? "Backward"
    : type === CommandType.TURN_LEFT ? "Turn left"
    : type === CommandType.TURN_RIGHT ? "Turn right"
    : type === CommandType.SHOOT ? "Shoot"
    : type === CommandType.SHIELD ? "Shield"
    : type === CommandType.BLAST ? "Blast"
    : type === CommandType.MINE ? "Place mine"
    : type === CommandType.LASER ? "Laser" : "Stay";
}

const DIRECTION_NAMES = ["North", "East", "South", "West"];

export function CommandIcon({ type, size = 20 }: { type: string; size?: number }) {
  if (isCardCommand(type)) return <CardIcon type={type} size={size} />;
  const props = { size, "aria-hidden": true } as const;
  switch (type) {
    case CommandType.MOVE_FORWARD: return <ArrowUp {...props} data-testid="forward-arrow" />;
    case CommandType.MOVE_BACKWARD: return <ArrowDown {...props} data-testid="backward-arrow" />;
    case CommandType.TURN_LEFT: return <RotateCcw {...props} />;
    case CommandType.TURN_RIGHT: return <RotateCw {...props} />;
    case CommandType.SHOOT: return <Crosshair {...props} />;
    case CommandType.SHIELD: return <Shield {...props} />;
    case CommandType.BLAST: return <Bomb {...props} />;
    case CommandType.MINE: return <CircleDot {...props} />;
    case CommandType.LASER: return <Zap {...props} />;
    default: return <Circle {...props} />;
  }
}

/**
 * Shared derived program state for the Polytopia-style layout:
 * the active program strip at the top, the Program panel and the
 * Cards panel (each opened from its own circle button at the
 * bottom) all read from this so they can never disagree.
 */
export function deriveProgramState(props: any) {
  const { battle, commandQueue, lockedMoves, lastProgrammedMoves, isPending, cardTrashId, lockedCardTrashId } = props;
  const maxCommands = commandLimitFor(battle.playerRobot, PLAYER_MAX_COMMANDS);
  const drained = PLAYER_MAX_COMMANDS - maxCommands;
  const isLocked = isPending || !!lockedMoves?.length || battle.phase !== "PROGRAMMING";
  // A locked program stays on display while waiting and during
  // playback: server locked moves first, then the program this
  // device locked (the queue itself is cleared on lock-in).
  const lastMoves = Array.isArray(lastProgrammedMoves)
    ? lastProgrammedMoves
    : lastProgrammedMoves?.commands ?? [];
  const displayQueue = lockedMoves?.length
    ? lockedMoves
    : isLocked && lastMoves.length
      ? lastMoves
      : commandQueue;
  const cardHandSize = normalizeCardHandSize(battle.cardHandSize);
  const hand = cardHandSize > 0 ? cleanHand(battle.playerRobot.cardHand, battle.enabledCards) : [];
  const queuedCards = displayQueue.filter((c: any) => isCardCommand(c.type));
  const trashMarked = cardTrashId || lockedCardTrashId || null;
  const previousMoves = !isLocked ? lastMoves : [];
  const playback = props.playback ?? {};
  const isPlayback = !!playback.isReplaying;
  const userPlaybackIndex =
    isPlayback && String(playback.activeReplayId ?? "") === String(battle.playerRobot.id)
      ? playback.currentCommandIndex ?? -1
      : -1;
  const userPlayedCount = isPlayback
    ? Math.max(
        playback.executedMoveCounts?.[battle.playerRobot.id] ?? 0,
        userPlaybackIndex > 0 ? userPlaybackIndex : 0
      )
    : 0;
  const lockLabel = isPending ? "LOCKING..." : isLocked ? "LOCKED" : "LOCK PROGRAM";
  const lockDisabled =
    isLocked || commandQueue.length === 0 || battle.phase !== "PROGRAMMING" || props.isGameOver;
  const cardsStatus = isLocked
    ? queuedCards.length
      ? `Playing ${queuedCards.map((c: any) => cardLabel(c.type)).join(", ")} this turn.`
      : trashMarked
        ? "Trading in a card this turn (type stays private)."
        : "No card action this turn."
    : queuedCards.length || trashMarked
      ? `${queuedCards.length ? `${queuedCards.map((c: any) => cardLabel(c.type)).join(", ")} queued. ` : ""}${trashMarked ? "One card marked to trade in." : ""}`
      : "";
  return {
    maxCommands, drained, isLocked, displayQueue,
    cardHandSize, hand, queuedCards, trashMarked, previousMoves,
    isPlayback, userPlaybackIndex, userPlayedCount,
    lockLabel, lockDisabled, cardsStatus,
  };
}

/**
 * The active program, always visible at the top of the game
 * view: just the register slots, full width, no other text
 * (click a queued command to remove it; last turn's moves sit
 * greyed above the register each was for). Turn/phase lives in the
 * Settings panel and the screen-reader readouts.
 */
export function ActiveProgramBar(props: any) {
  const { battle, commandQueue, setCommandQueue, onProgramEdit, stripTestId = "active-program", flushTop = false, rail = false } = props;
  const s = deriveProgramState(props);
  return (
    <div
      data-testid={stripTestId}
      data-tutorial-target="active-program"
      className={`flex w-full items-center ${flushTop ? "pointer-events-none absolute inset-x-0 top-0 z-40 bg-transparent px-3 pb-0 pt-[calc(0.25rem+env(safe-area-inset-top))] sm:px-4 [&_button]:pointer-events-auto" : "relative z-40 flex-shrink-0 bg-transparent px-1 py-1"}`}
    >
      <div className="sr-only" role="status" aria-live="polite" data-testid={`${stripTestId}-readout`}>
        {(() => {
          if (!s.displayQueue.length) return s.cardHandSize > 0
            ? `No commands queued yet. Your private card hand: ${s.hand.length ? s.hand.map((c: any) => cardLabel(c.type)).join(", ") : "empty"}. Play any number of cards, each taking one of your register slots, and/or trade one in.`
            : "No commands queued yet.";
          const steps = s.displayQueue.map((cmd: any, i: number) => `${i + 1}: ${commandLabel(cmd.type)}`);
          const handText = s.cardHandSize > 0
            ? ` Your private card hand: ${s.hand.length ? s.hand.map((c: any) => cardLabel(c.type)).join(", ") : "empty"}. Play any number of cards, each taking one of your register slots, and/or trade one in.${s.trashMarked ? " You marked a card to trade in this turn." : ""}`
            : "";
          return `Your robit faces ${DIRECTION_NAMES[battle.playerRobot.facing] ?? battle.playerRobot.facing}. ${s.drained ? `Blast drain: ${s.drained} fewer slot${s.drained > 1 ? "s" : ""} this turn, ${s.maxCommands} of ${PLAYER_MAX_COMMANDS}. ` : ""}Queued program: ${steps.join(". ")}.${handText} Hazards and other robits may change this during execution.`;
        })()}
      </div>
      <div className="flex min-w-0 w-full flex-1 flex-col gap-0.5">
        {s.previousMoves.length > 0 && (
          <ol
            aria-hidden="true"
            data-testid="previous-program-row"
            className="pointer-events-none flex min-w-0 w-full items-center gap-1"
          >
            {Array.from({ length: s.maxCommands }).map((_, slotIndex) => {
              const prev = s.previousMoves[slotIndex];
              return (
                <li
                  key={`previous-${slotIndex}`}
                  data-testid="previous-move"
                  data-slot-index={slotIndex}
                  className="flex h-6 min-w-0 flex-1 items-center justify-center text-slate-400 opacity-70 grayscale sm:h-7"
                >
                  {prev && <CommandIcon type={prev.type} size={16} />}
                </li>
              );
            })}
          </ol>
        )}
      <ol
        aria-label="Active program registers"
        data-testid="program-registers"
        className="flex min-w-0 w-full flex-1 items-stretch gap-1"
      >
        {s.displayQueue.map((cmd: any, slotIndex: number) => {
          const cmdLabel = commandLabel(cmd.type);
          const playbackState = !s.isPlayback
            ? undefined
            : slotIndex === s.userPlaybackIndex
              ? "current"
              : slotIndex < s.userPlayedCount
                ? "played"
                : "upcoming";
          return (
            <li key={cmd.id} className="flex min-w-0 flex-1">
              <button
                type="button"
                data-tutorial-target="queue-slot"
                data-playback-state={playbackState}
                aria-current={playbackState === "current" ? "step" : undefined}
                aria-label={`${rail ? `${slotIndex + 1} ${cmdLabel}` : cmdLabel}${playbackState === "current" ? " (playing now)" : playbackState === "played" ? " (already played)" : s.isLocked ? " (locked)" : ", click to remove"}`}
                title={cmdLabel}
                disabled={s.isLocked}
                onClick={() =>
                  !s.isLocked && (onProgramEdit?.("remove", 1, cmd.type), setCommandQueue(commandQueue.filter((c: any) => c.id !== cmd.id)))
                }
                style={{ borderRadius: "var(--theme-control-radius, 0.375rem)" }}
                className={`relative flex ${rail ? "h-14" : "h-11 sm:h-12"} w-full items-center justify-center border-2 shadow-md transition-all ${playbackState === "current" ? "scale-[1.04] border-amber-300 bg-amber-400/90 text-slate-950 ring-2 ring-amber-200 ring-offset-1 ring-offset-transparent" : playbackState === "played" ? "border-[var(--theme-register-border)] bg-[var(--theme-register-bg)] text-slate-400 opacity-45 grayscale" : "border-[var(--theme-register-border)] bg-[var(--theme-register-bg)] text-[var(--theme-ink)]"} ${s.isLocked ? "cursor-default" : "hover:border-rose-500 active:scale-90"}`}
              >
                {rail && <span aria-hidden="true" className="absolute left-1 top-0.5 text-[9px] font-black opacity-60">{slotIndex + 1}</span>}
                <CommandIcon type={cmd.type} size={rail ? 24 : 20} />
              </button>
            </li>
          );
        })}
        {Array.from({ length: Math.max(0, s.maxCommands - s.displayQueue.length) }).map((_, i) => (
          <li key={`empty-${i}`} className="flex min-w-0 flex-1">
            <div
              data-testid="empty-register"
              style={{ borderRadius: "var(--theme-control-radius, 0.375rem)" }}
              className={`relative ${rail ? "h-14" : "h-11 sm:h-12"} w-full border-2 border-dashed border-[var(--theme-register-border)] bg-[var(--theme-register-bg)] shadow-md`}
            >
              {rail && <span aria-hidden="true" className="absolute left-1 top-0.5 text-[9px] font-black text-[var(--theme-ink)] opacity-60">{s.displayQueue.length + i + 1}</span>}
            </div>
          </li>
        ))}
      </ol>
      </div>
      {s.previousMoves.length > 0 && (
        <span className="sr-only" data-testid="previous-program" role="status">
          Previous turn program: {s.previousMoves.map((c: any, i: number) => `${i + 1}: ${commandLabel(c.type)}`).join(". ")}. Greyed previous moves show above the register each was for.
        </span>
      )}
    </div>
  );
}


/**
 * The LOCK PROGRAM button, shared by the mobile Program sheet
 * and the desktop rail footer (where it stays pinned across tab
 * switches and playback). Same derived state, same tutorial
 * target, same disabled rules in both places; only the chrome
 * differs. The rail variant carries the filled-register count
 * from the Tabbed Rail mock as a sublabel.
 */
export function LockProgramButton(props: any) {
  const { executeTurn, rail = false } = props;
  const s = deriveProgramState(props);
  if (!rail) {
    return (
      <button
        type="button"
        data-tutorial-target="lock-program"
        onClick={executeTurn}
        disabled={s.lockDisabled}
        className="min-w-0 flex-1 rounded-md bg-fuchsia-600 px-6 py-2.5 text-xs font-black uppercase tracking-widest text-white transition-colors hover:bg-fuchsia-500 active:scale-[0.98] disabled:opacity-30 disabled:grayscale neon-glow-magenta"
      >
        {s.lockLabel}
      </button>
    );
  }
  return (
    <button
      type="button"
      data-tutorial-target="lock-program"
      data-testid="rail-lock-program"
      onClick={executeTurn}
      disabled={s.lockDisabled}
      className="flex w-full flex-col items-center justify-center gap-0.5 rounded-xl bg-cyan-400 px-6 py-3 text-slate-950 shadow-lg transition-colors hover:bg-cyan-300 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 disabled:grayscale focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
    >
      <span className="text-base font-black uppercase tracking-widest">{s.lockLabel}</span>
      <span className="text-[11px] font-bold opacity-80">
        {s.displayQueue.length} of {s.maxCommands} registers filled
      </span>
    </button>
  );
}

/**
 * Program panel content: command palette, clear and lock. The
 * registers themselves live in the top strip, so this panel is
 * only the controls that fill them.
 */
export function ProgramPanelContent(props: any) {
  const { battle, commandQueue, setCommandQueue, addToQueue, playerLockStatus, isMultiplayer, onProgramEdit, setCardTrashId, hideLock = false, rail = false } = props;
  const s = deriveProgramState(props);
  const paletteDisabled = (extra = false) =>
    s.isLocked || extra || commandQueue.length >= s.maxCommands || battle.phase !== "PROGRAMMING";
  return (
    <div>
      {s.drained > 0 && (
        <div className="sr-only" role="status">
          Blast drain: {s.drained} fewer programmable slot{s.drained > 1 ? "s" : ""} this turn ({s.maxCommands} of {PLAYER_MAX_COMMANDS})
        </div>
      )}
      {isMultiplayer && (
        <div
          className="sr-only"
          aria-live="polite"
          data-testid="lock-status"
        >
          {[battle.playerRobot, ...battle.enemies].map((robot: any) => {
            const locked =
              robot.id === battle.playerRobot.id
                ? s.isLocked
                : (playerLockStatus || []).some(
                    (entry: any) => String(entry.playerId) === String(robot.id)
                  );
            return (
              <span key={robot.id} className="mr-3">
                {robot.name}:{" "}
                <span className={locked ? "text-emerald-400" : "text-slate-500"}>
                  {locked ? "Locked in" : "Programming"}
                </span>
              </span>
            );
          })}
        </div>
      )}
      <div data-testid="move-commands" className={`grid grid-cols-4 ${rail ? "gap-2.5" : "gap-1.5"}`}>
        <button
          type="button"
          disabled={paletteDisabled()}
          data-tutorial-target="cmd-left"
          onClick={(e) => addToQueue(CommandType.TURN_LEFT, e.detail)}
          className={`flex flex-col items-center gap-1 rounded bg-slate-800 font-bold text-slate-300 transition-all hover:bg-slate-700 active:bg-cyan-900/40 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${rail ? "p-4 text-[11px] uppercase tracking-widest" : "p-2 text-[9px]"}`}
        >
          <RotateCcw size={rail ? 26 : 18} aria-hidden="true" />
          LEFT
        </button>
        <button
          type="button"
          disabled={paletteDisabled()}
          data-tutorial-target="cmd-move"
          onClick={(e) => addToQueue(CommandType.MOVE_FORWARD, e.detail)}
          className={`flex flex-col items-center gap-1 rounded bg-slate-800 font-bold text-slate-300 transition-all hover:bg-slate-700 active:bg-cyan-900/40 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${rail ? "p-4 text-[11px] uppercase tracking-widest" : "p-2 text-[9px]"}`}
        >
          <ArrowUp size={rail ? 26 : 18} aria-hidden="true" />
          FORWARD
        </button>
        <button
          type="button"
          disabled={paletteDisabled()}
          data-tutorial-target="cmd-right"
          onClick={(e) => addToQueue(CommandType.TURN_RIGHT, e.detail)}
          className={`flex flex-col items-center gap-1 rounded bg-slate-800 font-bold text-slate-300 transition-all hover:bg-slate-700 active:bg-cyan-900/40 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${rail ? "p-4 text-[11px] uppercase tracking-widest" : "p-2 text-[9px]"}`}
        >
          <RotateCw size={rail ? 26 : 18} aria-hidden="true" />
          RIGHT
        </button>
        <button
          type="button"
          disabled={paletteDisabled()}
          data-tutorial-target="cmd-stay"
          onClick={(e) => addToQueue(CommandType.STAY, e.detail)}
          className={`flex flex-col items-center gap-1 rounded bg-slate-800 font-bold text-slate-300 transition-all hover:bg-slate-700 active:bg-cyan-900/40 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${rail ? "p-4 text-[11px] uppercase tracking-widest" : "p-2 text-[9px]"}`}
        >
          <Circle size={rail ? 26 : 18} aria-hidden="true" />
          STAY
        </button>
      </div>
      <div className={`${rail ? "mt-3" : "mt-2"} flex items-center gap-2`}>
        {s.isLocked ? (
          <span
            role="status"
            className="shrink-0 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-fuchsia-400"
          >
            Program locked
          </span>
        ) : (
          <button
            type="button"
            data-tutorial-target="clear-buffer"
            onClick={() => { onProgramEdit?.("clear", commandQueue.length); setCommandQueue([]); setCardTrashId?.(null); }}
            disabled={commandQueue.length === 0}
            className="shrink-0 rounded border border-rose-500/60 bg-rose-500/10 px-3 py-2.5 text-[10px] font-black uppercase tracking-widest text-rose-400 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Clear Buffer
          </button>
        )}
        {!hideLock && <LockProgramButton {...props} />}
      </div>
    </div>
  );
}

/**
 * Cards panel content: the private hand, play/trash per card.
 * Opened from the Cards circle button at the bottom.
 */
export function CardsPanelContent(props: any) {
  const { battle, commandQueue, addCardToQueue, setCardTrashId, rail = false } = props;
  const s = deriveProgramState(props);
  if (s.cardHandSize === 0) {
    return (
      <p className="px-1 pb-1 text-xs text-slate-400" role="status">
        Cards are off in this game. Turn on a card hand size in the game setup to play with cards.
      </p>
    );
  }
  return (
    <div>
      <p className="sr-only" role="status">{s.cardsStatus}</p>
      {s.hand.length === 0 ? (
        <p className="px-1 pb-1 text-xs text-slate-400">No cards in hand. A fresh hand is dealt after this turn.</p>
      ) : (
        <ul className={`mx-auto grid grid-cols-3 gap-2 sm:gap-3 ${rail ? "w-full max-w-none" : s.hand.length > 3 ? "max-w-md" : "max-w-xl"}`}>
          {s.hand.map((card: any) => {
            const opt = CARD_OPTIONS.find((o) => o.id === card.type)!;
            const isQueued = s.queuedCards.some((c: any) => c.cardId === card.id);
            const isTrash = s.trashMarked === card.id;
            return (
              <li key={card.id} data-testid="hand-card" style={{ borderRadius: "calc(var(--theme-control-radius, 0.375rem) * 2)", boxShadow: "var(--theme-panel-shadow, 0 10px 25px rgba(0,0,0,0.35))" }} className={`relative ${rail ? "aspect-[5/4]" : "aspect-[5/7]"} w-full overflow-hidden border-2 ${isQueued ? "border-amber-300 bg-amber-100 text-slate-950" : isTrash ? "border-rose-400 bg-rose-100 text-slate-950" : "border-amber-500/70 bg-[#f8fafc] text-[#0f172a]"}`}>
                <div className="flex h-full flex-col items-center justify-between gap-1 p-2 pt-4">
                  <button
                    type="button"
                    data-tutorial-target={`card-${card.type.toLowerCase()}`}
                    aria-label={`Play ${opt.label} card in a register slot`}
                    aria-pressed={isQueued}
                    title={isQueued ? `${opt.label} queued` : `Play ${opt.label} card`}
                    disabled={s.isLocked || isQueued || isTrash || commandQueue.length >= s.maxCommands || battle.phase !== "PROGRAMMING"}
                    onClick={() => addCardToQueue?.(card)}
                    className="flex min-h-11 flex-1 w-full flex-col items-center justify-center gap-1 rounded-lg text-[#92400e] transition hover:bg-amber-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <CardIcon type={card.type} size={36} />
                    <span className="text-center text-[10px] font-black uppercase leading-tight tracking-wide text-[#0f172a] sm:text-xs">
                      {opt.label}
                      {isQueued ? <span className="block text-[9px] text-[#92400e]">Queued</span> : null}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-tutorial-target={`card-trade-${card.type.toLowerCase()}`}
                    aria-label={isTrash ? `Unmark ${opt.label} card from trade in` : `Trade in ${opt.label} card this turn`}
                    aria-pressed={isTrash}
                    title={isTrash ? `Unmark ${opt.label} from trade in` : `Trade in ${opt.label} card`}
                    disabled={s.isLocked || isQueued || (!!s.trashMarked && !isTrash) || battle.phase !== "PROGRAMMING"}
                    onClick={() => setCardTrashId?.(isTrash ? null : card.id)}
                    className="flex h-8 w-full shrink-0 items-center justify-center gap-1 rounded-md border border-rose-500/60 bg-white/70 px-1 text-[#9f1239] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    <ArrowLeftRight size={14} aria-hidden="true" /> <span className="text-[9px] font-black uppercase tracking-widest sm:text-[10px]">{isTrash ? "Unmark" : "Trade in"}</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
