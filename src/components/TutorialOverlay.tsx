import React from "react";
import { CommandType } from "../types";
import { TUTORIAL_INSPECT_TILE } from "../game/tutorial";
import { track } from "../analytics";

export const TUTORIAL_DONE_KEY = "robits_tutorial_done";
export const tutorialDone = () => {
  try { return localStorage.getItem(TUTORIAL_DONE_KEY) === "1"; } catch { return false; }
};
export const markTutorialDone = () => {
  try { localStorage.setItem(TUTORIAL_DONE_KEY, "1"); } catch {}
};
/**
 * The tutorial query param carries the step index, so the app can
 * read it on load and restore the programmed moves for that step:
 * /arcade?tutorial=0 is the first teaching step.
 */
export const tutorialUrl = () => "/arcade?tutorial=0&forceNew=true";
export const parseTutorialStep = (search: string): number | null => {
  const raw = new URLSearchParams(search).get("tutorial");
  if (raw === null) return null;
  const step = Number.parseInt(raw, 10);
  return Number.isFinite(step) && step >= 0 ? step : null;
};

export interface TutorialQueueItem {
  type: CommandType;
  cardId?: string;
}

interface TutorialStep {
  /** One short sentence. No headings, no paragraphs. */
  body: string;
  /** data-tutorial-target value to spotlight. */
  target?: string;
  /**
   * When set, the step only advances when the player acts on the
   * highlighted element (click/tap, or Enter/Space on it). Next stays
   * disabled until then, and clicks on every other tutorial target
   * (command buttons, queue slots, toggles, tiles) are blocked, so
   * an incorrect move cannot be programmed at all.
   */
  action?: string;
  /** How many times the highlighted action must be performed. */
  actionCount?: number;
  /** Advance automatically once the game reaches this state. */
  waitFor?: "turn2";
  /**
   * The programmed queue at the start of this step. The app sets
   * the queue from this whenever the step changes, so going Back
   * unprograms moves from later steps and loading a step from the
   * query param restores its program.
   */
  queue: TutorialQueueItem[];
  cardTrashId?: string | null;
  /** Panel that should be open for this step, if any. */
  panel?: "settings" | "players" | "program" | "cards" | null;
}

const M = { type: CommandType.MOVE_FORWARD };
const R = { type: CommandType.TURN_RIGHT };
const DOUBLE = {
  type: CommandType.CARD_DOUBLE_FORWARD,
  cardId: "tutorial-card-double-forward",
};
const TRADE_UTURN = "tutorial-card-u-turn";
const INSPECT_TARGET = `tile-${TUTORIAL_INSPECT_TILE.x}-${TUTORIAL_INSPECT_TILE.y}`;

// Show, don't tell: one short sentence per beat, in the order a
// new player needs each thing, walking one whole two-turn game.
// Every action target is either on the board, a circle button, or
// inside the panel this step opens; circle buttons always stay
// tappable, so closing a panel can never trap the player.
export const TUTORIAL_STEPS: TutorialStep[] = [
  { body: "This is you. First to 3 coins wins.", target: "tile-0-0", panel: null, queue: [] },
  { body: "Tap Players.", target: "players-toggle", action: "Tap Players", panel: null, queue: [] },
  { body: "Tap a player to find them on the board.", target: "player-bot-0", action: "Tap the other player", panel: "players", queue: [] },
  { body: "Tap a hazard to see what it does.", target: INSPECT_TARGET, action: "Tap the conveyor", panel: null, queue: [] },
  { body: "Tap it again to close that.", target: INSPECT_TARGET, action: "Tap the conveyor again", panel: null, queue: [] },
  { body: "Tap Program.", target: "program-toggle", action: "Tap Program", panel: null, queue: [] },
  { body: "Tap RIGHT to program a move.", target: "cmd-right", action: "Tap RIGHT", panel: "program", queue: [] },
  { body: "Tap that move up top to remove it.", target: "queue-slot", action: "Tap the queued move", panel: null, queue: [R] },
  { body: "Tap Cards.", target: "cards-toggle", action: "Tap Cards", panel: null, queue: [] },
  { body: "Tap Double Forward to use it.", target: "card-card_double_forward", action: "Tap Double Forward", panel: "cards", queue: [] },
  { body: "Trade in U-Turn for a new card.", target: "card-trade-card_u_turn", action: "Trade in U-Turn", panel: "cards", queue: [DOUBLE] },
  { body: "Tap Program.", target: "program-toggle", action: "Tap Program", panel: null, queue: [DOUBLE], cardTrashId: TRADE_UTURN },
  { body: "Tap FORWARD for the next coin.", target: "cmd-move", action: "Tap FORWARD", panel: "program", queue: [DOUBLE], cardTrashId: TRADE_UTURN },
  { body: "Tap FORWARD again.", target: "cmd-move", action: "Tap FORWARD", panel: "program", queue: [DOUBLE, M], cardTrashId: TRADE_UTURN },
  { body: "Tap RIGHT to turn south.", target: "cmd-right", action: "Tap RIGHT", panel: "program", queue: [DOUBLE, M, M], cardTrashId: TRADE_UTURN },
  { body: "Tap FORWARD once more.", target: "cmd-move", action: "Tap FORWARD", panel: "program", queue: [DOUBLE, M, M, R], cardTrashId: TRADE_UTURN },
  { body: "Tap LOCK PROGRAM. Empty slots just stay.", target: "lock-program", action: "Tap LOCK PROGRAM", panel: "program", queue: [DOUBLE, M, M, R, M], cardTrashId: TRADE_UTURN },
  { body: "Watch both programs play out.", waitFor: "turn2", panel: null, queue: [] },
  { body: "Last turn sits above this turn.", target: "active-program", panel: null, queue: [] },
  { body: "Tap FORWARD twice to take the win.", target: "cmd-move", action: "Tap FORWARD", actionCount: 2, panel: "program", queue: [] },
  { body: "Tap LOCK PROGRAM.", target: "lock-program", action: "Tap LOCK PROGRAM", panel: "program", queue: [M, M] },
];

function visibleTarget(name: string): HTMLElement | null {
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(`[data-tutorial-target="${name}"]`)
  );
  return (
    candidates.find((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }) ?? null
  );
}

export interface TutorialBattleState {
  turnCount: number;
  playerCoins: number;
  coinsToWin: number;
}

export const TutorialOverlay: React.FC<{
  onClose: () => void;
  battleState?: TutorialBattleState;
  /** Step restored from the tutorial query param. */
  initialStep?: number;
  /**
   * Fired whenever the step changes (including the first render),
   * with the programmed queue for that step, so the app can set
   * the queue accordingly. Going Back unprograms later moves.
   */
  onStepChange?: (step: number, queue: TutorialQueueItem[], cardTrashId: string | null) => void;
  /** Hide the tutorial display while a move is playing. */
  hidden?: boolean;
  /** Desktop rail pins players at the top; no Players tab exists. */
  desktopRail?: boolean;
}> = ({ onClose, battleState, initialStep = 0, onStepChange, hidden = false, desktopRail = false }) => {
  const [step, setStep] = React.useState(() =>
    Math.min(Math.max(initialStep, 0), TUTORIAL_STEPS.length - 1)
  );
  const [rect, setRect] = React.useState<DOMRect | null>(null);
  const [targetVisible, setTargetVisible] = React.useState(true);
  const [hint, setHint] = React.useState("");
  const [actionProgress, setActionProgress] = React.useState(0);
  const nextRef = React.useRef<HTMLButtonElement>(null);
  const skipRef = React.useRef<HTMLButtonElement>(null);
  const baseStep = TUTORIAL_STEPS[step];
  const current: TutorialStep = desktopRail && step === 1
    ? { ...baseStep, body: "Players stay pinned up top.", target: "players", action: undefined, panel: null }
    : desktopRail && step === 2
      ? { ...baseStep, panel: null }
      : baseStep;
  const isLast = step === TUTORIAL_STEPS.length - 1;
  // Never trap the player: if the highlighted element is not on
  // screen (collapsed panel, layout change), Next stays enabled.
  const gated = Boolean(current.action) && targetVisible;
  const waitSatisfied =
    current.waitFor === "turn2" ? (battleState?.turnCount ?? 1) >= 2 : true;
  const waiting = Boolean(current.waitFor) && !waitSatisfied;

  const startedRef = React.useRef(false);
  React.useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    track("tutorial_started", { start_step: initialStep, total_steps: TUTORIAL_STEPS.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useEffect(() => {
    track("tutorial_step_viewed", { step, total_steps: TUTORIAL_STEPS.length, has_action: !!current.action });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);
  const finish = React.useCallback((outcome: "completed" | "skipped" = "completed", atStep: number = TUTORIAL_STEPS.length - 1) => {
    track(outcome === "completed" ? "tutorial_completed" : "tutorial_skipped", { step: atStep, total_steps: TUTORIAL_STEPS.length, progress_bucket: atStep >= TUTORIAL_STEPS.length - 1 ? "complete" : atStep >= 8 ? "late" : atStep >= 4 ? "middle" : "early" });
    markTutorialDone();
    onClose();
  }, [onClose]);

  const goToStep = React.useCallback(
    (next: number) => {
      const clamped = Math.min(Math.max(next, 0), TUTORIAL_STEPS.length - 1);
      setHint("");
      setActionProgress(0);
      if (clamped > step) track("tutorial_step_completed", { step, total_steps: TUTORIAL_STEPS.length });
      setStep(clamped);
      onStepChange?.(clamped, TUTORIAL_STEPS[clamped].queue, TUTORIAL_STEPS[clamped].cardTrashId ?? null);
    },
    [onStepChange]
  );

  // Report the restored step once on mount so the app programs the
  // queue for it (query-param restore).
  const reportedInitialRef = React.useRef(false);
  React.useEffect(() => {
    if (reportedInitialRef.current) return;
    reportedInitialRef.current = true;
    onStepChange?.(step, TUTORIAL_STEPS[step].queue, TUTORIAL_STEPS[step].cardTrashId ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A single tap can double-fire click events on some devices;
  // count one physical action once so a step never skips ahead
  // (and a move is never programmed twice).
  const lastActionAtRef = React.useRef(0);
  const advanceFromAction = React.useCallback((clickDetail = 1) => {
    const now = Date.now();
    if (clickDetail > 0 && now - lastActionAtRef.current < 60) return;
    lastActionAtRef.current = now;
    const needed = TUTORIAL_STEPS[step].actionCount ?? 1;
    if (actionProgress + 1 < needed) {
      setActionProgress(actionProgress + 1);
      setHint("");
      return;
    }
    // No closing slide: locking the winning program ends the
    // tutorial and leaves the playback and win screen to speak.
    if (isLast) {
      finish();
      return;
    }
    goToStep(step + 1);
  }, [step, actionProgress, isLast, finish, goToStep]);

  // The watch step advances on its own when turn 2 starts.
  React.useEffect(() => {
    if (!current.waitFor || !waitSatisfied) return;
    goToStep(step + 1);
  }, [current.waitFor, waitSatisfied, step, goToStep]);

  // Spotlight tracking: follow the target through scroll/resize/layout.
  // Only the spotlight ring moves; nothing here scrolls the page or
  // shifts layout, and state only changes when the rect actually does.
  React.useEffect(() => {
    if (hidden || !current.target) { setRect(null); setTargetVisible(true); return; }
    const update = () => {
      const el = visibleTarget(current.target!);
      setTargetVisible(Boolean(el));
      const next = el ? el.getBoundingClientRect() : null;
      setRect((prev) =>
        prev && next &&
        Math.abs(prev.left - next.left) < 1 &&
        Math.abs(prev.top - next.top) < 1 &&
        Math.abs(prev.width - next.width) < 1 &&
        Math.abs(prev.height - next.height) < 1
          ? prev
          : next
      );
    };
    update();
    const id = window.setInterval(update, 250);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [current.target, step, hidden]);

  // Focus the first thing the player needs to click: the gated
  // element itself (Enter/Space performs the action), otherwise
  // the Next button. Never the heading text.
  React.useEffect(() => {
    if (hidden) return;
    const el = current.target ? visibleTarget(current.target) : null;
    if (el && current.action) {
      // No scrollIntoView: the tutorial must not move the page or
      // any UI element the player is looking at.
      el.focus({ preventScroll: true });
    } else if (nextRef.current && !nextRef.current.disabled) {
      nextRef.current.focus({ preventScroll: true });
    } else {
      // Next is disabled while waiting; focus the first enabled
      // control instead of the heading text.
      skipRef.current?.focus({ preventScroll: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, hidden]);

  // Gating: only the highlighted element's action advances, and
  // clicks on every other tutorial target are blocked outright, so
  // an incorrect move cannot be programmed during a step. (The one
  // deliberate wrong move is its own step.) Wait steps block
  // programming targets too; playback is running then anyway.
  React.useEffect(() => {
    if (hidden) return;
    const onClick = (e: MouseEvent) => {
      const targetEl = (e.target as HTMLElement).closest?.("[data-tutorial-target]");
      if (!targetEl) return;
      const targetName = targetEl.getAttribute("data-tutorial-target");
      if (current.action && targetName === current.target) {
        // Let the element's own handler run, then advance.
        window.setTimeout(() => advanceFromAction(e.detail), 0);
      } else if (targetName?.endsWith("-toggle")) {
        // Circle buttons always work: closing a panel must never
        // trap the player away from the button that reopens it.
        return;
      } else {
        e.preventDefault();
        e.stopPropagation();
        if (current.action) setHint(`Not yet. ${current.action} to continue.`);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const targetEl = (e.target as HTMLElement).closest?.("[data-tutorial-target]");
      if (!targetEl) return;
      const targetName = targetEl.getAttribute("data-tutorial-target");
      if (current.action && targetName === current.target) {
        // Board tiles select on Enter/Space without a DOM click.
        if (current.target?.startsWith("tile-")) window.setTimeout(() => advanceFromAction(e.detail), 0);
      } else if (targetName?.endsWith("-toggle")) {
        return;
      } else {
        // Buttons would otherwise fire a click on Enter/Space;
        // block the key so the wrong move is never programmed.
        e.preventDefault();
        e.stopPropagation();
        if (current.action) setHint(`Not yet. ${current.action} to continue.`);
      }
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [current.action, current.target, advanceFromAction, hidden]);

  // While a move is playing, hide the whole tutorial display so
  // the player can watch the board.
  if (hidden) return null;

  const cardAtTop = rect
    ? rect.top + rect.height / 2 > window.innerHeight / 2
    : Boolean(current.panel);

  return (
    <>
      {rect && (
        <div
          aria-hidden="true"
          data-testid="tutorial-spotlight"
          className="pointer-events-none fixed z-[79] rounded-lg border-2 border-cyan-300 motion-safe:animate-pulse"
          style={{
            left: rect.left - 4,
            top: rect.top - 4,
            width: rect.width + 8,
            height: rect.height + 8,
            boxShadow: "0 0 18px rgba(34, 211, 238, 0.8)",
          }}
        />
      )}
      <div
        data-testid="tutorial-card-wrap"
        data-placement={cardAtTop ? "top" : "bottom"}
        className={`pointer-events-none fixed inset-x-0 z-[80] flex justify-center px-3 lg:justify-start lg:px-6 ${
          // Opposite the target: panel and circle steps put the
          // card up top (below the registers), board and register
          // steps put it low (above the circles). It never sits on
          // the thing the player needs to see or tap.
          cardAtTop
            ? "top-[calc(4.75rem+env(safe-area-inset-top))]"
            : "bottom-[calc(4.75rem+env(safe-area-inset-bottom))]"
        }`}
      >
        <section
          role="dialog"
          aria-modal="false"
          aria-label="Tutorial"
          aria-describedby="tutorial-body"
          className="pointer-events-none flex w-full max-w-md items-center gap-2 rounded-2xl border border-cyan-500/50 bg-slate-950/95 px-3 py-2 shadow-2xl backdrop-blur [&_button]:pointer-events-auto"
        >
          <div className="min-w-0 flex-1">
            <p id="tutorial-body" className="text-sm font-bold text-slate-100" aria-live="polite">
              {current.body}
              {(current.actionCount ?? 1) > 1 && gated ? ` (${actionProgress} of ${current.actionCount})` : ""}
            </p>
            {hint && (
              <p className="text-xs font-bold text-amber-300" role="alert">{hint}</p>
            )}
            <p className="text-[10px] font-black uppercase tracking-widest text-cyan-500">
              {step + 1} of {TUTORIAL_STEPS.length}
            </p>
          </div>
          <button type="button" ref={skipRef} onClick={() => finish("skipped", step)} className="min-h-[44px] shrink-0 rounded px-2 text-xs font-bold uppercase tracking-widest text-slate-400 hover:text-slate-200">
            Skip
          </button>
          <button
            type="button"
            onClick={() => goToStep(step - 1)}
            disabled={step === 0 || Boolean(current.waitFor)}
            className="min-h-[44px] shrink-0 rounded border border-slate-600 px-3 text-xs font-black uppercase tracking-widest text-slate-200 disabled:opacity-40"
          >
            Back
          </button>
          <button
            type="button"
            ref={nextRef}
            onClick={() => (isLast ? finish("completed", step) : goToStep(step + 1))}
            disabled={gated || waiting}
            aria-describedby={gated ? "tutorial-gate-hint" : undefined}
            className="min-h-[44px] shrink-0 rounded bg-cyan-500 px-3 text-xs font-black uppercase tracking-widest text-slate-950 disabled:opacity-40"
          >
            {isLast ? "Finish" : "Next"}
          </button>
          {gated && (
            <p id="tutorial-gate-hint" className="sr-only">
              Next is disabled until you {current.action?.toLowerCase()}.
            </p>
          )}
        </section>
      </div>
    </>
  );
};
