import { useEffect, useRef, useState } from "react";
import { ArrowUp, ChevronDown, ChevronUp, X, Circle, RotateCcw, RotateCw, Crosshair, Shield, Bomb, Zap, CircleDot, Trash2, createLucideIcon } from "lucide-react";

// Lucide "playing-cards-fan" (lucide.dev/icons/playing-cards-fan),
// added in a newer lucide-react than this repo pins; built with
// createLucideIcon from the official icon paths instead of a
// major-version upgrade.
const PlayingCardsFan = createLucideIcon("playing-cards-fan", [
  ["path", { d: "M12.65 7.65a2 2 0 0 1 2.629-1.046l5.51 2.374a2 2 0 0 1 1.046 2.628l-3.957 9.184a2 2 0 0 1-2.628 1.046l-5.51-2.374a2 2 0 0 1-1.046-2.628z", key: "15jvxw" }],
  ["path", { d: "M18 7.777V4a2 2 0 0 0-2-2h-6a2 2 0 0 0-2 2v10a2 2 0 0 0 1.137 1.805", key: "y6hc3m" }],
  ["path", { d: "m8 4.389-4.364.809a2 2 0 0 0-1.602 2.33l1.822 9.833a2 2 0 0 0 2.331 1.602l2.542-.47", key: "t01ww5" }],
]);
import { CardIcon } from "./CardIcon";
import { CommandType } from "../types";
import { PLAYER_MAX_COMMANDS } from "../game/utils";
import { normalizeSpecialMoves, commandLimitFor, SPECIAL_MOVE_OPTIONS } from "../game/specials";
import { CARD_OPTIONS, cardLabel, cleanHand, isCardCommand, normalizeCardHandSize } from "../game/cards";

export function commandLabel(type: string): string {
  if (isCardCommand(type)) return cardLabel(type);
  return type === CommandType.MOVE_FORWARD ? "Forward"
    : type === CommandType.TURN_LEFT ? "Turn left"
    : type === CommandType.TURN_RIGHT ? "Turn right"
    : type === CommandType.SHOOT ? "Shoot"
    : type === CommandType.SHIELD ? "Shield"
    : type === CommandType.BLAST ? "Blast"
    : type === CommandType.MINE ? "Place mine"
    : type === CommandType.LASER ? "Laser" : "Stay";
}
import { track } from "../analytics";

const DIRECTION_NAMES = ["North", "East", "South", "West"];

function CommandIcon({ type, size = 20 }: { type: string; size?: number }) {
  if (isCardCommand(type)) return <CardIcon type={type} size={size} />;
  const props = { size, "aria-hidden": true } as const;
  switch (type) {
    case CommandType.MOVE_FORWARD: return <ArrowUp {...props} data-testid="forward-arrow" />;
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

export function ProgramCommands({
  playerLockStatus,
  commandQueue,
  setCommandQueue,
  addToQueue,
  executeTurn,
  battle,
  isGameOver,
  lockedMoves,
  lastProgrammedMoves,
  isMultiplayer,
  isPending,
  onExpandedChange,
  onProgramEdit,
  cardTrashId,
  setCardTrashId,
  lockedCardTrashId,
  addCardToQueue,
}: any) {
  // Open by default so the programming controls are visible right
  // away; the player can collapse it with the summary bar.
  const [sheetExpanded, setSheetExpanded] = useState(true);
  const [cardsOpen, setCardsOpen] = useState(false);
  // The cards icon lives in an existing row on each breakpoint:
  // the summary bar on desktop, the sheet header on mobile
  // (same pattern as Clear Buffer), so it needs a ref per copy
  // for focus return.
  const cardsLinkDesktopRef = useRef<HTMLButtonElement>(null);
  const cardsLinkMobileRef = useRef<HTMLButtonElement>(null);
  const cardsCloseRef = useRef<HTMLButtonElement>(null);
  const closeCards = () => {
    setCardsOpen(false);
    const desktop = typeof window !== "undefined" && !!window.matchMedia?.("(min-width: 1024px)").matches;
    (desktop ? cardsLinkDesktopRef : cardsLinkMobileRef).current?.focus();
  };
  useEffect(() => {
    if (!cardsOpen) return;
    cardsCloseRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeCards(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardsOpen]);
  useEffect(() => { onExpandedChange?.(sheetExpanded); }, [sheetExpanded, onExpandedChange]);
  const specialMoves = normalizeSpecialMoves(battle.specialMoves);
  const maxCommands = commandLimitFor(battle.playerRobot, PLAYER_MAX_COMMANDS);
  const drained = PLAYER_MAX_COMMANDS - maxCommands;
  const isLocked = isPending || !!lockedMoves?.length || battle.phase !== "PROGRAMMING";
  // A locked program stays on display while waiting and during
  // playback: server locked moves first, then the program this
  // device locked (the queue itself is cleared on lock-in).
  const displayQueue = lockedMoves?.length
    ? lockedMoves
    : isLocked && lastProgrammedMoves?.length
      ? lastProgrammedMoves
      : commandQueue;
  const cardHandSize = normalizeCardHandSize(battle.cardHandSize);
  const hand = cardHandSize > 0 ? cleanHand(battle.playerRobot.cardHand) : [];
  const queuedCards = displayQueue.filter((c: any) => isCardCommand(c.type));
  const queuedCard = queuedCards[0];
  const trashMarked = cardTrashId || lockedCardTrashId || null;
  const previousMoves = !isLocked && Array.isArray(lastProgrammedMoves)
    ? lastProgrammedMoves
    : !isLocked && lastProgrammedMoves?.commands
      ? lastProgrammedMoves.commands
      : [];
  // Locking collapses the programming panel so the board gets the
  // space during waiting/playback. The player panel is unaffected,
  // and the locked program is still there if the player reopens it.
  // When the next programming phase begins, it opens back up.
  const wasLockedRef = useRef(isLocked);
  useEffect(() => {
    if (isLocked && !wasLockedRef.current) setSheetExpanded(false);
    if (!isLocked && wasLockedRef.current) setSheetExpanded(true);
    wasLockedRef.current = isLocked;
  }, [isLocked]);

  // Mobile: only the slim summary bar is in flow, at a constant
  // height in every phase, so the board never resizes between
  // programming and playback (the #73 grid-stability invariant).
  // The full controls expand as an overlay sheet above the bar,
  // covering the board temporarily instead of reflowing it.
  // Desktop (lg) follows the same pattern in flow: one summary
  // bar on top, collapsible controls below it, open by default.
  const lockLabel = isPending ? "LOCKING..." : isLocked ? "LOCKED" : "LOCK PROGRAM";
  const lockDisabled =
    isLocked || commandQueue.length === 0 || battle.phase !== "PROGRAMMING" || isGameOver;
  const cardsStatus = isLocked
    ? queuedCards.length
      ? `Playing ${queuedCards.map((c: any) => cardLabel(c.type)).join(", ")} this turn.`
      : trashMarked
        ? "Trashing a card this turn (type stays private)."
        : "No card action this turn."
    : queuedCards.length || trashMarked
      ? `${queuedCards.length ? `${queuedCards.map((c: any) => cardLabel(c.type)).join(", ")} queued. ` : ""}${trashMarked ? "One card marked to trash." : ""}`
      : "";
  // Textless playing-cards-fan button with hand-count badge,
  // rendered into an existing row (desktop summary bar, mobile
  // sheet header) instead of taking a row of its own.
  const cardsButton = (ref: any, className: string) => (
    <button
      type="button"
      ref={ref}
      data-testid="cards-link"
      aria-label="Open cards"
      aria-haspopup="dialog"
      aria-expanded={cardsOpen}
      title="Cards"
      onClick={() => setCardsOpen(true)}
      className={`relative shrink-0 items-center justify-center rounded-md text-amber-300 transition hover:bg-amber-500/15 hover:text-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${className}`}
    >
      <PlayingCardsFan size={26} aria-hidden="true" />
      <span aria-hidden="true" data-testid="cards-count" className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-0.5 text-[10px] font-black leading-none text-slate-950">
        {hand.length}
      </span>
    </button>
  );
  return (
    <div className="relative w-full max-w-none flex-shrink-0 mt-1">
      <div className="sr-only" role="status" aria-live="polite" data-testid="queued-readout">
          {(() => {
            if (!displayQueue.length) return cardHandSize > 0
              ? `No commands queued yet. Your private card hand: ${hand.length ? hand.map((c: any) => cardLabel(c.type)).join(", ") : "empty"}. Play any number of cards, each taking one of your register slots, and/or trash one.`
              : "No commands queued yet.";
            const steps = displayQueue.map((cmd: any, i: number) => `${i + 1}: ${commandLabel(cmd.type)}`);
            const handText = cardHandSize > 0
              ? ` Your private card hand: ${hand.length ? hand.map((c: any) => cardLabel(c.type)).join(", ") : "empty"}. Play any number of cards, each taking one of your register slots, and/or trash one.${trashMarked ? " You marked a card to trash this turn." : ""}`
              : "";
            return `Your robit faces ${DIRECTION_NAMES[battle.playerRobot.facing] ?? battle.playerRobot.facing}. ${drained ? `Blast drain: ${drained} fewer slot${drained > 1 ? "s" : ""} this turn, ${maxCommands} of ${PLAYER_MAX_COMMANDS}. ` : ""}Queued program: ${steps.join(". ")}.${handText} Hazards and other robits may change this during execution.`;
          })()}
        </div>
      {/* Summary bar (mobile pattern, both breakpoints): expand
          toggle, program status, Clear Buffer, Lock on mobile. */}
      <div className="flex items-center gap-2 bg-slate-900/95 border-t border-slate-800 px-2 py-0.5 backdrop-blur-sm">
        <button
          type="button"
          onClick={() => { track("program_panel_toggled", { open: !sheetExpanded, surface: "summary_bar" }); setSheetExpanded((v) => !v); }}
          aria-expanded={sheetExpanded}
          aria-controls="program-commands-sheet"
          data-tutorial-target="program-toggle"
          aria-label={sheetExpanded ? "Program: collapse programming panel" : "Program: expand programming panel"}
          className="flex items-center gap-1 rounded px-2 py-2 text-[10px] font-black uppercase tracking-widest text-cyan-400 hover:bg-slate-800"
        >
          {sheetExpanded ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronUp size={16} aria-hidden="true" />}
          Program
        </button>
        <span className="flex-1" />
        {cardHandSize > 0 && (
          <>
            <span className="hidden min-w-0 truncate text-[10px] text-slate-400 lg:block" role="status">
              {cardsStatus}
            </span>
            {cardsButton(cardsLinkDesktopRef, "hidden h-8 w-8 lg:flex")}
          </>
        )}
        {isLocked ? (
          <span
            role="status"
            className="hidden lg:block shrink-0 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-fuchsia-400"
          >
            Program locked
          </span>
        ) : (
          <button
            type="button"
            data-tutorial-target="clear-buffer"
            onClick={() => { onProgramEdit?.("clear", commandQueue.length); setCommandQueue([]); setCardTrashId?.(null); }}
            disabled={commandQueue.length === 0}
            className="hidden lg:block shrink-0 rounded border border-rose-500/60 bg-rose-500/10 px-3 py-2 text-[10px] font-black text-rose-400 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40 transition-colors uppercase tracking-widest"
          >
            Clear Buffer
          </button>
        )}
        <button
          data-tutorial-target="lock-program"
          onClick={executeTurn}
          disabled={lockDisabled}
          className="lg:hidden bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-30 disabled:grayscale text-white font-black py-2 px-4 rounded-md text-xs uppercase tracking-widest"
        >
          {lockLabel}
        </button>
      </div>

      <div
        id="program-commands-sheet"
        className={`${sheetExpanded ? "block" : "hidden"} absolute inset-x-0 bottom-full z-40 max-h-[70svh] overflow-y-auto lg:static lg:max-h-none lg:overflow-visible bg-slate-900/95 border-t border-slate-800 p-2 backdrop-blur-sm rounded-t-xl lg:rounded-t-none shadow-[0_-10px_20px_rgba(0,0,0,0.5)] lg:shadow-none lg:relative`}
      >
        {/* Mobile sheet header, as before the desktop rework:
            Clear Buffer / status, locked banner, X to close.
            Desktop keeps Clear Buffer in the summary bar instead. */}
        <div className="flex lg:hidden justify-between items-center mb-2 px-1 gap-2">
          {isLocked ? (
            <span
              role="status"
              className="px-3 py-2 text-[10px] font-black uppercase tracking-widest text-fuchsia-400"
            >
              Program locked
            </span>
          ) : (
            <button
              type="button"
              data-tutorial-target="clear-buffer"
              onClick={() => { onProgramEdit?.("clear", commandQueue.length); setCommandQueue([]); setCardTrashId?.(null); }}
              disabled={commandQueue.length === 0}
              className="rounded border border-rose-500/60 bg-rose-500/10 px-3 py-2 text-[10px] font-black text-rose-400 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40 transition-colors uppercase tracking-widest"
            >
              Clear Buffer
            </button>
          )}
          {cardHandSize > 0 && (
            <>
              <span className="min-w-0 flex-1 truncate text-right text-[10px] text-slate-400" role="status">
                {cardsStatus}
              </span>
              {cardsButton(cardsLinkMobileRef, "flex h-11 w-11")}
            </>
          )}
          <button
            type="button"
            onClick={() => setSheetExpanded(false)}
            aria-label="Close programming panel"
            className="shrink-0 rounded p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {drained > 0 && (
          <div className="mb-2 px-1 text-[10px] font-bold uppercase tracking-widest text-amber-400" role="status">
            Blast drain: {drained} fewer programmable slot{drained > 1 ? "s" : ""} this turn ({maxCommands} of {PLAYER_MAX_COMMANDS})
          </div>
        )}
        {isMultiplayer && (
          <div
            className="mb-2 px-1 text-[10px] font-bold uppercase tracking-widest text-slate-400"
            aria-live="polite"
            data-testid="lock-status"
          >
            {[battle.playerRobot, ...battle.enemies].map((robot: any) => {
              const locked =
                robot.id === battle.playerRobot.id
                  ? isLocked
                  : (playerLockStatus || []).some(
                      (s: any) => String(s.playerId) === String(robot.id)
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


        <div className="grid grid-cols-1 gap-2 items-stretch lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          {/* Current Queue */}
          <div className="relative">
            <div className={`flex items-stretch justify-center gap-2 bg-slate-950 p-2 rounded-lg border border-slate-800 overflow-x-auto min-h-[52px] lg:min-h-[64px] lg:h-full`}>
              {displayQueue.map((cmd, cmdIdx) => {
                const cmdLabel = commandLabel(cmd.type);
                
                return (
                <button
                  key={cmd.id}
                  data-tutorial-target="queue-slot"
                  aria-label={`${cmdLabel}${isLocked ? " (locked)" : ", click to remove"}`}
                  title={cmdLabel}
                  disabled={isLocked}
                  onClick={() =>
                    !isLocked && (onProgramEdit?.("remove", 1, cmd.type), setCommandQueue(commandQueue.filter((c) => c.id !== cmd.id)))
                  }
                  className={`flex-1 min-h-full flex-shrink-0 border rounded-md flex items-center justify-center text-white transition-all transform ${isLocked ? "bg-slate-800 border-fuchsia-700/70 cursor-default" : "bg-slate-800 hover:bg-rose-900/50 border-slate-700 hover:border-rose-500 active:scale-90"}`}
                >
                  <CommandIcon type={cmd.type} size={20} />
                </button>
                );
              })}
              {Array.from({
                length: Math.max(0, maxCommands - displayQueue.length),
              }).map((_, i) => {
                const slotIndex = displayQueue.length + i;
                const prev = previousMoves[slotIndex];
                return (
                  <div
                    key={i}
                    data-testid="empty-register"
                    {...(prev ? {
                      role: "img",
                      "aria-label": `Empty register ${slotIndex + 1}. Previous turn: ${commandLabel(prev.type)}`,
                      title: `Previous turn: ${commandLabel(prev.type)}`,
                    } : {})}
                    className="relative flex-1 flex-shrink-0 bg-slate-900/20 border border-dashed border-slate-800 rounded-md"
                  >
                    {prev && (
                      <span
                        data-testid="previous-ghost"
                        aria-hidden="true"
                        className="absolute right-1 top-1 flex text-slate-400 opacity-70 grayscale"
                      >
                        <CommandIcon type={prev.type} size={16} />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>


          {previousMoves.length > 0 && (
            <span className="sr-only" data-testid="previous-program" role="status">
              Previous turn program: {previousMoves.map((c: any, i: number) => `${i + 1}: ${commandLabel(c.type)}`).join(". ")}. Greyed previous moves show in the top right of empty registers.
            </span>
          )}

          {cardsOpen && cardHandSize > 0 && (
            <div
              className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/70 safe-area-overlay-sm sm:items-center"
              onClick={(e) => { if (e.target === e.currentTarget) closeCards(); }}
            >
              <section
                role="dialog"
                aria-modal="true"
                aria-label="Your private card hand"
                data-testid="cards-modal"
                className="max-h-[85svh] w-full max-w-2xl overflow-y-auto rounded-xl border border-amber-500/40 bg-slate-900 p-3 shadow-2xl sm:p-4"
              >
                <div className="flex items-start gap-2 px-1 pb-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-amber-300">
                      <PlayingCardsFan size={16} aria-hidden="true" /> Your cards (private)
                    </h3>
                    <p className="pt-1 text-[11px] text-slate-400" role="status">
                      {isLocked
                        ? queuedCards.length
                          ? `Playing ${queuedCards.map((c: any) => cardLabel(c.type)).join(", ")} this turn.`
                          : trashMarked
                            ? "Trashing a card this turn (type stays private)."
                            : "No card action this turn."
                        : queuedCards.length || trashMarked
                          ? `${queuedCards.length ? `${queuedCards.map((c: any) => cardLabel(c.type)).join(", ")} queued. ` : ""}${trashMarked ? "One card marked to trash." : "Play more cards or trash one."}`
                          : "Play any number of cards, each taking one of your register slots, and/or trash one. Hands refill after the turn."}
                    </p>
                  </div>
                  <button
                    type="button"
                    ref={cardsCloseRef}
                    onClick={closeCards}
                    aria-label="Close cards"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-slate-300 hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>
              {hand.length === 0 ? (
                <p className="px-1 pb-1 text-xs text-slate-400">No cards in hand. A fresh hand is dealt after this turn.</p>
              ) : (
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {hand.map((card: any) => {
                    const opt = CARD_OPTIONS.find((o) => o.id === card.type)!;
                                        const isQueued = queuedCards.some((c: any) => c.cardId === card.id);
                    const isTrash = trashMarked === card.id;
                    return (
                      <li key={card.id} className={`rounded-md border p-1.5 sm:p-2 ${isQueued ? "border-amber-300 bg-amber-400/20" : isTrash ? "border-rose-400 bg-rose-500/10" : "border-amber-500/30 bg-slate-950/60"}`}>
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <button
                            type="button"
                            data-tutorial-target={`card-${card.type.toLowerCase()}`}
                            aria-label={`Play ${opt.label} card in a register slot`}
                            aria-pressed={isQueued}
                            title={isQueued ? `${opt.label} queued` : `Play ${opt.label} card`}
                            disabled={isLocked || isQueued || isTrash || commandQueue.length >= maxCommands || battle.phase !== "PROGRAMMING"}
                            onClick={() => addCardToQueue?.(card)}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-amber-400/60 bg-amber-500/15 text-amber-300 transition hover:bg-amber-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <CardIcon type={card.type} size={24} />
                          </button>
                          <span className="order-3 w-full min-w-0 text-center text-[10px] sm:order-none sm:w-auto sm:flex-1 sm:text-left font-black uppercase leading-tight tracking-wide text-amber-300 sm:text-xs">
                            {opt.label}
                            {isQueued ? <span className="block text-[9px] text-amber-200">Queued</span> : null}
                          </span>
                          <button
                            type="button"
                            aria-label={isTrash ? `Unmark ${opt.label} card from trash` : `Trash ${opt.label} card this turn`}
                            aria-pressed={isTrash}
                            title={isTrash ? `Unmark ${opt.label} from trash` : `Trash ${opt.label} card`}
                            disabled={isLocked || isQueued || (!!trashMarked && !isTrash) || battle.phase !== "PROGRAMMING"}
                            onClick={() => setCardTrashId?.(isTrash ? null : card.id)}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded border border-rose-500/60 text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 disabled:cursor-not-allowed disabled:opacity-30 w-auto px-2"
                          >
                            <Trash2 size={16} aria-hidden="true" /> <span className="text-[10px] font-black uppercase tracking-widest">{isTrash ? "Unmark" : "Trash"}</span>
                          </button>
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-slate-400">{opt.desc}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="px-1 pt-2 text-[10px] text-slate-500">
                Other players see only how many cards you hold, never which ones. A played card is revealed when it executes; a trashed card stays private.
              </p>
                <button
                  type="button"
                  onClick={closeCards}
                  className="mt-3 w-full rounded-md bg-amber-500 px-4 py-2.5 text-xs font-black uppercase tracking-widest text-slate-950 hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  Done
                </button>
              </section>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col gap-2 relative">
            <div
              className={`grid gap-1 flex-grow ${
                4 + specialMoves.length <= 4
                  ? "grid-cols-4"
                  : 4 + specialMoves.length <= 6
                    ? "grid-cols-3 sm:grid-cols-6"
                    : "grid-cols-5 sm:grid-cols-9"
              }`}
            >
              <button
                disabled={
                  isLocked ||
                  commandQueue.length >= maxCommands ||
                  battle.phase !== "PROGRAMMING"
                }
                data-tutorial-target="cmd-left"
                onClick={(e) => addToQueue(CommandType.TURN_LEFT, e.detail)}
                className="bg-slate-800 hover:bg-slate-700 disabled:opacity-30 px-1 py-1.5 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40" 
              >
                <RotateCcw size={18} /> 
                LEFT
              </button>
              <button
                disabled={
                  isLocked ||
                  commandQueue.length >= maxCommands ||
                  battle.phase !== "PROGRAMMING"
                }
                data-tutorial-target="cmd-move"
                onClick={(e) => addToQueue(CommandType.MOVE_FORWARD, e.detail)}
                className="bg-slate-800 hover:bg-slate-700 disabled:opacity-30 px-1 py-1.5 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40" 
              >
                <ArrowUp size={18} /> 
                FORWARD
              </button>
              <button
                disabled={
                  isLocked ||
                  commandQueue.length >= maxCommands ||
                  battle.phase !== "PROGRAMMING"
                }
                data-tutorial-target="cmd-right"
                onClick={(e) => addToQueue(CommandType.TURN_RIGHT, e.detail)}
                className="bg-slate-800 hover:bg-slate-700 disabled:opacity-30 px-1 py-1.5 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40" 
              >
                <RotateCw size={18} /> 
                RIGHT
              </button>
              <button
                disabled={
                  isLocked ||
                  commandQueue.length >= maxCommands ||
                  battle.phase !== "PROGRAMMING"
                }
                data-tutorial-target="cmd-stay"
                onClick={(e) => addToQueue(CommandType.STAY, e.detail)}
                className="bg-slate-800 hover:bg-slate-700 disabled:opacity-30 px-1 py-1.5 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40" 
              >
                <Circle size={18} />
                STAY
              </button>
              {specialMoves.map((special) => {
                const opt = SPECIAL_MOVE_OPTIONS.find((o) => o.id === special)!;
                const Icon = special === CommandType.SHOOT ? Crosshair : special === CommandType.SHIELD ? Shield : special === CommandType.MINE ? CircleDot : special === CommandType.LASER ? Zap : Bomb;
                return (
                  <button
                    key={special}
                    disabled={isLocked || commandQueue.length >= maxCommands || battle.phase !== "PROGRAMMING"}
                    data-tutorial-target={`special-${special.toLowerCase()}`}
                    onClick={(e) => addToQueue(special, e.detail)}
                    aria-label={`${opt.label}: ${opt.desc}`}
                    title={opt.desc}
                    className="bg-fuchsia-950/60 hover:bg-fuchsia-900/60 disabled:opacity-30 px-1 py-1.5 rounded text-[9px] font-bold text-fuchsia-200 border border-fuchsia-800/50 flex flex-col items-center gap-1 transition-all active:bg-fuchsia-900/40"
                  >
                    <Icon size={18} />
                    {opt.label.toUpperCase()}
                  </button>
                );
              })}
            </div>
            <button
              data-tutorial-target="lock-program"
              onClick={executeTurn}
              disabled={lockDisabled}
              className="hidden lg:block w-full max-w-full box-border bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-30 disabled:grayscale text-white font-black py-1.5 px-6 rounded-md text-xs transition-colors active:scale-[0.98] neon-glow-magenta"
            >
              {lockLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}