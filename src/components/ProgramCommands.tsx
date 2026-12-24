import { Circle, RotateCcw, RotateCw, Crosshair, Shield, Bomb, Zap, CircleDot, Trash2, ArrowUp, createLucideIcon } from "lucide-react";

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

const DIRECTION_NAMES = ["North", "East", "South", "West"];

export function CommandIcon({ type, size = 20 }: { type: string; size?: number }) {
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

/**
 * Shared derived program state for the Polytopia-style layout:
 * the active program strip at the top, the Program panel and the
 * Cards panel (each opened from its own circle button at the
 * bottom) all read from this so they can never disagree.
 */
export function deriveProgramState(props: any) {
  const { battle, commandQueue, lockedMoves, lastProgrammedMoves, isPending, cardTrashId, lockedCardTrashId } = props;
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
  const trashMarked = cardTrashId || lockedCardTrashId || null;
  const previousMoves = !isLocked && Array.isArray(lastProgrammedMoves)
    ? lastProgrammedMoves
    : !isLocked && lastProgrammedMoves?.commands
      ? lastProgrammedMoves.commands
      : [];
  const lockLabel = isPending ? "LOCKING..." : isLocked ? "LOCKED" : "LOCK PROGRAM";
  const lockDisabled =
    isLocked || commandQueue.length === 0 || battle.phase !== "PROGRAMMING" || props.isGameOver;
  const cardsStatus = isLocked
    ? queuedCards.length
      ? `Playing ${queuedCards.map((c: any) => cardLabel(c.type)).join(", ")} this turn.`
      : trashMarked
        ? "Trashing a card this turn (type stays private)."
        : "No card action this turn."
    : queuedCards.length || trashMarked
      ? `${queuedCards.length ? `${queuedCards.map((c: any) => cardLabel(c.type)).join(", ")} queued. ` : ""}${trashMarked ? "One card marked to trash." : ""}`
      : "";
  return {
    specialMoves, maxCommands, drained, isLocked, displayQueue,
    cardHandSize, hand, queuedCards, trashMarked, previousMoves,
    lockLabel, lockDisabled, cardsStatus,
  };
}

/**
 * The active program, always visible in a slim strip at the top
 * of the game view: turn/phase on the left, the register slots
 * (click a queued command to remove it; empty slots ghost last
 * turn's move in their top right), and an optional right-hand
 * slot for the skip-playback control.
 */
export function ActiveProgramBar(props: any) {
  const { battle, commandQueue, setCommandQueue, onProgramEdit, turnPhaseText, rightSlot } = props;
  const s = deriveProgramState(props);
  return (
    <div
      data-testid="active-program"
      className="relative z-40 flex w-full flex-shrink-0 items-center gap-2 border-b border-slate-800 bg-slate-900/90 px-2 py-1.5 backdrop-blur-sm"
    >
      <div className="sr-only" role="status" aria-live="polite" data-testid="queued-readout">
        {(() => {
          if (!s.displayQueue.length) return s.cardHandSize > 0
            ? `No commands queued yet. Your private card hand: ${s.hand.length ? s.hand.map((c: any) => cardLabel(c.type)).join(", ") : "empty"}. Play any number of cards, each taking one of your register slots, and/or trash one.`
            : "No commands queued yet.";
          const steps = s.displayQueue.map((cmd: any, i: number) => `${i + 1}: ${commandLabel(cmd.type)}`);
          const handText = s.cardHandSize > 0
            ? ` Your private card hand: ${s.hand.length ? s.hand.map((c: any) => cardLabel(c.type)).join(", ") : "empty"}. Play any number of cards, each taking one of your register slots, and/or trash one.${s.trashMarked ? " You marked a card to trash this turn." : ""}`
            : "";
          return `Your robit faces ${DIRECTION_NAMES[battle.playerRobot.facing] ?? battle.playerRobot.facing}. ${s.drained ? `Blast drain: ${s.drained} fewer slot${s.drained > 1 ? "s" : ""} this turn, ${s.maxCommands} of ${PLAYER_MAX_COMMANDS}. ` : ""}Queued program: ${steps.join(". ")}.${handText} Hazards and other robits may change this during execution.`;
        })()}
      </div>
      <div className="flex min-w-0 shrink-0 items-center gap-1.5">
        <Zap size={14} aria-hidden="true" className={s.isLocked ? "text-slate-500" : "text-cyan-400"} />
        <span
          className="max-w-[7.5rem] text-[10px] font-black uppercase leading-tight tracking-wide text-slate-300 sm:max-w-none"
          data-testid="turn-phase"
        >
          {turnPhaseText}
        </span>
      </div>
      <ol
        aria-label="Active program registers"
        className="flex min-w-0 flex-1 items-stretch justify-center gap-1 sm:gap-1.5"
      >
        {s.displayQueue.map((cmd: any) => {
          const cmdLabel = commandLabel(cmd.type);
          return (
            <li key={cmd.id} className="flex min-w-0 flex-1 sm:max-w-16">
              <button
                type="button"
                data-tutorial-target="queue-slot"
                aria-label={`${cmdLabel}${s.isLocked ? " (locked)" : ", click to remove"}`}
                title={cmdLabel}
                disabled={s.isLocked}
                onClick={() =>
                  !s.isLocked && (onProgramEdit?.("remove", 1, cmd.type), setCommandQueue(commandQueue.filter((c: any) => c.id !== cmd.id)))
                }
                className={`flex h-11 w-full items-center justify-center rounded-md border text-white transition-all sm:h-12 ${s.isLocked ? "cursor-default border-fuchsia-700/70 bg-slate-800" : "border-slate-700 bg-slate-800 hover:border-rose-500 hover:bg-rose-900/50 active:scale-90"}`}
              >
                <CommandIcon type={cmd.type} size={20} />
              </button>
            </li>
          );
        })}
        {Array.from({ length: Math.max(0, s.maxCommands - s.displayQueue.length) }).map((_, i) => {
          const slotIndex = s.displayQueue.length + i;
          const prev = s.previousMoves[slotIndex];
          return (
            <li key={`empty-${i}`} className="flex min-w-0 flex-1 sm:max-w-16">
              <div
                data-testid="empty-register"
                {...(prev ? {
                  role: "img",
                  "aria-label": `Empty register ${slotIndex + 1}. Previous turn: ${commandLabel(prev.type)}`,
                  title: `Previous turn: ${commandLabel(prev.type)}`,
                } : {})}
                className="relative h-11 w-full rounded-md border border-dashed border-slate-800 bg-slate-950/60 sm:h-12"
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
            </li>
          );
        })}
      </ol>
      {s.previousMoves.length > 0 && (
        <span className="sr-only" data-testid="previous-program" role="status">
          Previous turn program: {s.previousMoves.map((c: any, i: number) => `${i + 1}: ${commandLabel(c.type)}`).join(". ")}. Greyed previous moves show in the top right of empty registers.
        </span>
      )}
      {rightSlot ? <span className="flex shrink-0 items-center">{rightSlot}</span> : null}
    </div>
  );
}

/**
 * Program panel content: command palette, clear and lock. The
 * registers themselves live in the top strip, so this panel is
 * only the controls that fill them.
 */
export function ProgramPanelContent(props: any) {
  const { battle, commandQueue, setCommandQueue, addToQueue, executeTurn, playerLockStatus, isMultiplayer, onProgramEdit, setCardTrashId } = props;
  const s = deriveProgramState(props);
  const paletteDisabled = (extra = false) =>
    s.isLocked || extra || commandQueue.length >= s.maxCommands || battle.phase !== "PROGRAMMING";
  return (
    <div>
      {s.drained > 0 && (
        <div className="mb-2 px-1 text-[10px] font-bold uppercase tracking-widest text-amber-400" role="status">
          Blast drain: {s.drained} fewer programmable slot{s.drained > 1 ? "s" : ""} this turn ({s.maxCommands} of {PLAYER_MAX_COMMANDS})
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
      <div
        className={`grid gap-1.5 ${
          4 + s.specialMoves.length <= 4
            ? "grid-cols-4"
            : 4 + s.specialMoves.length <= 6
              ? "grid-cols-3 sm:grid-cols-6"
              : "grid-cols-5 sm:grid-cols-9"
        }`}
      >
        <button
          type="button"
          disabled={paletteDisabled()}
          data-tutorial-target="cmd-left"
          onClick={(e) => addToQueue(CommandType.TURN_LEFT, e.detail)}
          className="flex flex-col items-center gap-1 rounded bg-slate-800 p-2 text-[9px] font-bold text-slate-300 transition-all hover:bg-slate-700 active:bg-cyan-900/40 disabled:opacity-30"
        >
          <RotateCcw size={18} aria-hidden="true" />
          LEFT
        </button>
        <button
          type="button"
          disabled={paletteDisabled()}
          data-tutorial-target="cmd-move"
          onClick={(e) => addToQueue(CommandType.MOVE_FORWARD, e.detail)}
          className="flex flex-col items-center gap-1 rounded bg-slate-800 p-2 text-[9px] font-bold text-slate-300 transition-all hover:bg-slate-700 active:bg-cyan-900/40 disabled:opacity-30"
        >
          <ArrowUp size={18} aria-hidden="true" />
          FORWARD
        </button>
        <button
          type="button"
          disabled={paletteDisabled()}
          data-tutorial-target="cmd-right"
          onClick={(e) => addToQueue(CommandType.TURN_RIGHT, e.detail)}
          className="flex flex-col items-center gap-1 rounded bg-slate-800 p-2 text-[9px] font-bold text-slate-300 transition-all hover:bg-slate-700 active:bg-cyan-900/40 disabled:opacity-30"
        >
          <RotateCw size={18} aria-hidden="true" />
          RIGHT
        </button>
        <button
          type="button"
          disabled={paletteDisabled()}
          data-tutorial-target="cmd-stay"
          onClick={(e) => addToQueue(CommandType.STAY, e.detail)}
          className="flex flex-col items-center gap-1 rounded bg-slate-800 p-2 text-[9px] font-bold text-slate-300 transition-all hover:bg-slate-700 active:bg-cyan-900/40 disabled:opacity-30"
        >
          <Circle size={18} aria-hidden="true" />
          STAY
        </button>
        {s.specialMoves.map((special: any) => {
          const opt = SPECIAL_MOVE_OPTIONS.find((o) => o.id === special)!;
          const Icon = special === CommandType.SHOOT ? Crosshair : special === CommandType.SHIELD ? Shield : special === CommandType.MINE ? CircleDot : special === CommandType.LASER ? Zap : Bomb;
          return (
            <button
              type="button"
              key={special}
              disabled={paletteDisabled()}
              data-tutorial-target={`special-${String(special).toLowerCase()}`}
              onClick={(e) => addToQueue(special, e.detail)}
              aria-label={`${opt.label}: ${opt.desc}`}
              title={opt.desc}
              className="flex flex-col items-center gap-1 rounded border border-fuchsia-800/50 bg-fuchsia-950/60 p-2 text-[9px] font-bold text-fuchsia-200 transition-all hover:bg-fuchsia-900/60 active:bg-fuchsia-900/40 disabled:opacity-30"
            >
              <Icon size={18} aria-hidden="true" />
              {opt.label.toUpperCase()}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center gap-2">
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
        <button
          type="button"
          data-tutorial-target="lock-program"
          onClick={executeTurn}
          disabled={s.lockDisabled}
          className="min-w-0 flex-1 rounded-md bg-fuchsia-600 px-6 py-2.5 text-xs font-black uppercase tracking-widest text-white transition-colors hover:bg-fuchsia-500 active:scale-[0.98] disabled:opacity-30 disabled:grayscale neon-glow-magenta"
        >
          {s.lockLabel}
        </button>
      </div>
    </div>
  );
}

/**
 * Cards panel content: the private hand, play/trash per card.
 * Opened from the Cards circle button at the bottom.
 */
export function CardsPanelContent(props: any) {
  const { battle, commandQueue, addCardToQueue, setCardTrashId, onClose } = props;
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
      <p className="px-1 pb-2 text-[11px] text-slate-400" role="status">
        {s.isLocked
          ? s.cardsStatus
          : s.queuedCards.length || s.trashMarked
            ? `${s.queuedCards.length ? `${s.queuedCards.map((c: any) => cardLabel(c.type)).join(", ")} queued. ` : ""}${s.trashMarked ? "One card marked to trash." : "Play more cards or trash one."}`
            : "Play any number of cards, each taking one of your register slots, and/or trash one. Hands refill after the turn."}
      </p>
      {s.hand.length === 0 ? (
        <p className="px-1 pb-1 text-xs text-slate-400">No cards in hand. A fresh hand is dealt after this turn.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {s.hand.map((card: any) => {
            const opt = CARD_OPTIONS.find((o) => o.id === card.type)!;
            const isQueued = s.queuedCards.some((c: any) => c.cardId === card.id);
            const isTrash = s.trashMarked === card.id;
            return (
              <li key={card.id} className={`rounded-md border p-1.5 sm:p-2 ${isQueued ? "border-amber-300 bg-amber-400/20" : isTrash ? "border-rose-400 bg-rose-500/10" : "border-amber-500/30 bg-slate-950/60"}`}>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <button
                    type="button"
                    data-tutorial-target={`card-${card.type.toLowerCase()}`}
                    aria-label={`Play ${opt.label} card in a register slot`}
                    aria-pressed={isQueued}
                    title={isQueued ? `${opt.label} queued` : `Play ${opt.label} card`}
                    disabled={s.isLocked || isQueued || isTrash || commandQueue.length >= s.maxCommands || battle.phase !== "PROGRAMMING"}
                    onClick={() => addCardToQueue?.(card)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-amber-400/60 bg-amber-500/15 text-amber-300 transition hover:bg-amber-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <CardIcon type={card.type} size={24} />
                  </button>
                  <span className="order-3 w-full min-w-0 text-center text-[10px] font-black uppercase leading-tight tracking-wide text-amber-300 sm:order-none sm:w-auto sm:flex-1 sm:text-left sm:text-xs">
                    {opt.label}
                    {isQueued ? <span className="block text-[9px] text-amber-200">Queued</span> : null}
                  </span>
                  <button
                    type="button"
                    aria-label={isTrash ? `Unmark ${opt.label} card from trash` : `Trash ${opt.label} card this turn`}
                    aria-pressed={isTrash}
                    title={isTrash ? `Unmark ${opt.label} from trash` : `Trash ${opt.label} card`}
                    disabled={s.isLocked || isQueued || (!!s.trashMarked && !isTrash) || battle.phase !== "PROGRAMMING"}
                    onClick={() => setCardTrashId?.(isTrash ? null : card.id)}
                    className="flex h-11 w-auto shrink-0 items-center justify-center gap-1 rounded border border-rose-500/60 px-2 text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 disabled:cursor-not-allowed disabled:opacity-30"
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
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="mt-3 w-full rounded-md bg-amber-500 px-4 py-2.5 text-xs font-black uppercase tracking-widest text-slate-950 hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          Done
        </button>
      )}
    </div>
  );
}
