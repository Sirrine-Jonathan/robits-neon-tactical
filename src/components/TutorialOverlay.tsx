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

interface TutorialStep {
  title: string;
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
  queue: CommandType[];
  /** Panel that should be open for this step, if any. */
  panel?: "settings" | "players" | "program" | "cards" | null;
}

const M = CommandType.MOVE_FORWARD;
const R = CommandType.TURN_RIGHT;
const INSPECT_TARGET = `tile-${TUTORIAL_INSPECT_TILE.x}-${TUTORIAL_INSPECT_TILE.y}`;

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: "Board first, four circles",
    body: "Your program registers live in a strip at the top; the board fills the screen between them and four circle buttons at the bottom: Menu, Players, Program, and Cards, in that order. Tap a circle to open its panel; the active circle becomes a red X to close it, and the other circles switch panels directly. Players shows your place (1st, 2nd, and so on), Program shows a lock badge for locked or unlocked, and pan or pinch the board behind the floating registers and buttons.",
    target: "circle-bar",
    panel: null,
    queue: [],
  },
  {
    title: "Open your cards",
    body: "Cards are a private hand: in a normal game the host sets 0, 3, or 6 cards, and this tutorial deals you 3. A New badge means unseen cards are waiting. Open Cards to look at your hand; nobody else sees which cards you hold.",
    target: "cards-toggle",
    action: "Open Cards",
    panel: null,
    queue: [],
  },
  {
    title: "Cards take register slots",
    body: "In a real turn you may play any number of cards, and each played card takes one of your 7 register slots instead of adding an extra move. You may also mark one different card to trade in. Double Forward, U-Turn, Sidestep, Backstep, and rare Forward 3 all move relative to your facing. For this lesson, leave the hand unplayed and tap the red X where Cards was to close the panel; opening and closing clears the New badge.",
    target: "cards-toggle",
    action: "Close Cards",
    panel: "cards",
    queue: [],
  },
  {
    title: "Hazards resolve as you move",
    body: "Tap any tile to inspect it. Conveyors carry you, oil slides you with your momentum (not your facing), warps teleport to their matched pair, and rotators turn you. Lightning rerolls to a fresh open tile after everyone locks in, appears before the first move, and stays active throughout execution: ending a move on it skips your next command. Magnets sweep after every command and pull robits on any of the 8 neighboring tiles, diagonals included, at most once per robit per turn; selecting a magnet highlights its pull zone. Menu > Intel explains every hazard.",
    target: "board",
    panel: null,
    queue: [],
  },
  {
    title: "Inspect the conveyor",
    body: "You start in the top-left corner facing east, first to 3 coins wins. The highlighted tile is a conveyor belt: one FORWARD steps onto it and it carries you east onto the coin. Click the highlighted tile to inspect it.",
    target: INSPECT_TARGET,
    action: "Click the highlighted conveyor tile",
    panel: null,
    queue: [],
  },
  {
    title: "Dismiss the inspection",
    body: "That callout describes whatever is on a tile: hazards, coins, walls, robits. Click the same tile again to dismiss it.",
    target: INSPECT_TARGET,
    action: "Click the conveyor tile again",
    panel: null,
    queue: [],
  },
  {
    title: "Program a wrong move",
    body: "Each turn you program up to 7 commands, blind. Deliberately program a wrong one first: press RIGHT. Turning south now would drive you away from the coins.",
    target: "cmd-right",
    action: "Press RIGHT",
    panel: "program",
    queue: [],
  },
  {
    title: "Remove that move",
    body: "Changed your mind? Click the RIGHT move in your program to remove just that move.",
    target: "queue-slot",
    action: "Click the queued RIGHT move",
    panel: "program",
    queue: [R],
  },
  {
    title: "Ride the conveyor",
    body: "Now the real plan. Press FORWARD once: you step onto the conveyor and it carries you onto the first coin.",
    target: "cmd-move",
    action: "Press FORWARD",
    panel: "program",
    queue: [],
  },
  {
    title: "Drive east",
    body: "Press FORWARD twice more to collect the second coin along the top row. Execution is interleaved: your first move, the bot's first move, your second, and so on.",
    target: "cmd-move",
    action: "Press FORWARD",
    actionCount: 2,
    panel: "program",
    queue: [M],
  },
  {
    title: "Turn south",
    body: "Press RIGHT once to face south, down the column toward the winning coin.",
    target: "cmd-right",
    action: "Press RIGHT",
    panel: "program",
    queue: [M, M, M],
  },
  {
    title: "Drive south",
    body: "Press FORWARD once to head one tile south. That is five commands of seven.",
    target: "cmd-move",
    action: "Press FORWARD",
    panel: "program",
    queue: [M, M, M, R],
  },
  {
    title: "Lock with empty slots",
    body: "You do not have to fill every slot. Leave the last two empty and press LOCK PROGRAM: empty slots simply become Stay moves. Nobody sees your plan until it executes.",
    target: "lock-program",
    action: "Press LOCK PROGRAM",
    panel: "program",
    queue: [M, M, M, R, M],
  },
  {
    title: "Watch turn 1",
    body: "Playback runs both programs interleaved. During replay your current register is highlighted and registers already played grey out. You should end the turn with 2 coins, facing south two tiles above the winning coin. The bot also has 2.",
    waitFor: "turn2",
    panel: null,
    queue: [],
  },
  {
    title: "Last turn, above this turn",
    body: "Your previous program now sits greyed out above the current registers, each move above the slot it occupied. Use it to compare what just happened with what you program next. The Program circle lock is open again because this turn is unlocked.",
    target: "active-program",
    panel: null,
    queue: [],
  },
  {
    title: "Turn 2: take the win",
    body: "Press FORWARD twice. The second move collects your third coin and wins the game, one coin ahead of the bot.",
    target: "cmd-move",
    action: "Press FORWARD",
    actionCount: 2,
    panel: "program",
    queue: [],
  },
  {
    title: "Lock turn 2",
    body: "Press LOCK PROGRAM, empty slots and all. The final moves replay first, even if auto-skip is on, and only then is the winner declared. You can still press Skip during that final replay.",
    target: "lock-program",
    action: "Press LOCK PROGRAM",
    panel: "program",
    queue: [M, M],
  },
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
  onStepChange?: (step: number, queue: CommandType[]) => void;
  /** Hide the tutorial display while a move is playing. */
  hidden?: boolean;
}> = ({ onClose, battleState, initialStep = 0, onStepChange, hidden = false }) => {
  const [step, setStep] = React.useState(() =>
    Math.min(Math.max(initialStep, 0), TUTORIAL_STEPS.length - 1)
  );
  const [rect, setRect] = React.useState<DOMRect | null>(null);
  const [targetVisible, setTargetVisible] = React.useState(true);
  const [hint, setHint] = React.useState("");
  const [actionProgress, setActionProgress] = React.useState(0);
  const nextRef = React.useRef<HTMLButtonElement>(null);
  const skipRef = React.useRef<HTMLButtonElement>(null);
  const current = TUTORIAL_STEPS[step];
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
      onStepChange?.(clamped, TUTORIAL_STEPS[clamped].queue);
    },
    [onStepChange]
  );

  // Report the restored step once on mount so the app programs the
  // queue for it (query-param restore).
  const reportedInitialRef = React.useRef(false);
  React.useEffect(() => {
    if (reportedInitialRef.current) return;
    reportedInitialRef.current = true;
    onStepChange?.(step, TUTORIAL_STEPS[step].queue);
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
      if (current.action && targetEl.getAttribute("data-tutorial-target") === current.target) {
        // Let the element's own handler run, then advance.
        window.setTimeout(() => advanceFromAction(e.detail), 0);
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
      if (current.action && targetEl.getAttribute("data-tutorial-target") === current.target) {
        // Board tiles select on Enter/Space without a DOM click.
        if (current.target?.startsWith("tile-")) window.setTimeout(() => advanceFromAction(e.detail), 0);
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
            boxShadow: "0 0 0 9999px rgba(2, 6, 23, 0.55), 0 0 18px rgba(34, 211, 238, 0.8)",
          }}
        />
      )}
      <div
        className={`fixed inset-x-0 z-[80] flex justify-center safe-area-overlay-sm pointer-events-none ${
          // Fixed placement per step, decided by where the target
          // lives (program controls are at the bottom, so their
          // steps put the card on top). The card never flips sides
          // mid-step as layout shifts under it.
          current.target &&
          ["cmd-move", "cmd-right", "queue-slot", "lock-program", "circle-bar", "cards-toggle"].includes(current.target)
            ? "top-0"
            : "bottom-0"
        }`}
      >
        <section
          role="dialog"
          aria-modal="false"
          aria-labelledby="tutorial-title"
          aria-describedby="tutorial-body"
          // Clicks pass through the card body (only its buttons take
          // clicks), so the card can never cover or block the
          // highlighted element the player has to act on.
          className="pointer-events-none w-full max-w-lg rounded-2xl border border-cyan-500/50 bg-slate-950/95 p-4 shadow-2xl backdrop-blur [&_button]:pointer-events-auto"
        >
          <p className="text-[10px] font-black uppercase tracking-widest text-cyan-400">
            Tutorial {step + 1} of {TUTORIAL_STEPS.length}
          </p>
          <h2
            id="tutorial-title"
            className="mt-1 text-lg font-black text-slate-100"
          >
            {current.title}
          </h2>
          <p id="tutorial-body" className="mt-1 text-sm text-slate-300" aria-live="polite">
            {current.body}
          </p>
          {current.action && (
            <p className="mt-2 text-xs font-black uppercase tracking-widest text-cyan-300" role="status">
              {gated
                ? `Your move: ${current.action}${(current.actionCount ?? 1) > 1 ? ` (${actionProgress} of ${current.actionCount})` : ""}`
                : "Press Next to continue."}
            </p>
          )}
          {current.waitFor && (
            <p className="mt-2 text-xs font-black uppercase tracking-widest text-cyan-300" role="status">
              {waiting ? "Waiting for turn 2 to start..." : "Done."}
            </p>
          )}
          {hint && (
            <p className="mt-1 text-xs font-bold text-amber-300" role="alert">
              {hint}
            </p>
          )}
          <div className="mt-3 flex items-center justify-between gap-2">
            <button type="button" ref={skipRef} onClick={() => finish("skipped", step)} className="min-h-[44px] rounded px-3 text-xs font-bold uppercase tracking-widest text-slate-400 hover:text-slate-200">
              Skip
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => goToStep(step - 1)}
                disabled={step === 0 || Boolean(current.waitFor)}
                className="min-h-[44px] rounded border border-slate-600 px-4 text-xs font-black uppercase tracking-widest text-slate-200 disabled:opacity-40"
              >
                Back
              </button>
              <button
                type="button"
                ref={nextRef}
                onClick={() => (isLast ? finish("completed", step) : goToStep(step + 1))}
                disabled={gated || waiting}
                aria-describedby={gated ? "tutorial-gate-hint" : undefined}
                className="min-h-[44px] rounded bg-cyan-500 px-4 text-xs font-black uppercase tracking-widest text-slate-950 disabled:opacity-40"
              >
                {isLast ? "Finish" : "Next"}
              </button>
            </div>
          </div>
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
