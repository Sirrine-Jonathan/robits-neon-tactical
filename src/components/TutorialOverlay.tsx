import React from "react";

export const TUTORIAL_DONE_KEY = "robits_tutorial_done";
export const tutorialDone = () => {
  try { return localStorage.getItem(TUTORIAL_DONE_KEY) === "1"; } catch { return false; }
};
export const markTutorialDone = () => {
  try { localStorage.setItem(TUTORIAL_DONE_KEY, "1"); } catch {}
};
export const tutorialUrl = () => "/arcade?tutorial=1&forceNew=true";

interface TutorialStep {
  title: string;
  body: string;
  /** data-tutorial-target value to spotlight. */
  target?: string;
  /**
   * When set, the step only advances when the player acts on the
   * highlighted element (click/tap, or Enter/Space on it). Next stays
   * disabled until then, and clicks on other tutorial targets are
   * ignored so the game state cannot run ahead of the lesson.
   */
  action?: string;
  /** How many times the highlighted action must be performed. */
  actionCount?: number;
  /** Advance automatically once the game reaches this state. */
  waitFor?: "turn2" | "win";
}

const STEPS: TutorialStep[] = [
  {
    title: "Welcome to Robits",
    body: "A small 6x6 practice board against one bot. First to 3 coins wins, and if you follow these steps you will win in exactly two turns. The board, hazards, and coins are the same every time. Skip any time and just play.",
  },
  {
    title: "Inspect the board",
    body: "You start bottom-left facing east, the bot top-right facing west. Tap any tile on the highlighted board to inspect it. Walls block movement; conveyors, slicks, magnets, warps, rotators, shock, and a coin spawner are placed around the edges. Your route runs along the bottom, then turns north.",
    target: "board",
    action: "Tap a tile on the board",
  },
  {
    title: "Toggle the players",
    body: "The highlighted Players row shows everyone's coin count. Press it to toggle the player list open or closed. It starts closed on mobile so the board gets the space.",
    target: "players-toggle",
    action: "Press the Players row",
  },
  {
    title: "Toggle it back",
    body: "Press the Players row again (or the Close button at the bottom right of the open list) to put it back how it was. Both of you start on 0 of 3 coins.",
    target: "players-toggle",
    action: "Press the Players row again",
  },
  {
    title: "Toggle the program panel",
    body: "Your commands live in the program panel. Press the highlighted Program bar to collapse it and give the board more room.",
    target: "program-toggle",
    action: "Press the Program bar",
  },
  {
    title: "Open it back up",
    body: "Press the Program bar again to expand the panel. Each turn you queue up to 7 commands, blind, and execution is interleaved: your first move, the bot's first move, your second, and so on.",
    target: "program-toggle",
    action: "Press the Program bar again",
  },
  {
    title: "Turn 1: drive east",
    body: "Press MOVE three times. You will collect the coins one and three tiles east of you, ending the run with 2 of 3 coins.",
    target: "cmd-move",
    action: "Press MOVE",
    actionCount: 3,
  },
  {
    title: "Turn north",
    body: "Press LEFT once to face north, toward the winning coin at the top of your column.",
    target: "cmd-left",
    action: "Press LEFT",
  },
  {
    title: "Drive north",
    body: "Press MOVE twice to climb two tiles north. The bot is collecting its own two coins across the top in the meantime.",
    target: "cmd-move",
    action: "Press MOVE",
    actionCount: 2,
  },
  {
    title: "Add a special",
    body: "Specials ride in the same queue: Shoot, Shield, Mine, Laser, and Blast. Press SHIELD to fill your last slot with a shield that blocks one hit this turn.",
    target: "special-shield",
    action: "Press SHIELD",
  },
  {
    title: "Lock turn 1",
    body: "Your program is ready: MOVE, MOVE, MOVE, LEFT, MOVE, MOVE, SHIELD. Press LOCK PROGRAM to run the turn. Nobody sees your plan until it executes.",
    target: "lock-program",
    action: "Press LOCK PROGRAM",
  },
  {
    title: "Watch turn 1",
    body: "Playback runs both programs interleaved. You should end the turn with 2 coins, facing north two tiles below the winning coin. The bot also has 2. This step advances on its own when turn 2 starts.",
    waitFor: "turn2",
  },
  {
    title: "Turn 2: take the win",
    body: "Press MOVE twice. The second move collects your third coin and wins the game, one coin ahead of the bot.",
    target: "cmd-move",
    action: "Press MOVE",
    actionCount: 2,
  },
  {
    title: "Lock turn 2",
    body: "Press LOCK PROGRAM and watch the winning move run.",
    target: "lock-program",
    action: "Press LOCK PROGRAM",
  },
  {
    title: "You win",
    body: "Three coins in two turns, with the bot one coin short. That is the whole loop: program blind, lock, watch it play out, out-predict the other side. Finish to keep playing, or start a real match from the lobby.",
    waitFor: "win",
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
}> = ({ onClose, battleState }) => {
  const [step, setStep] = React.useState(0);
  const [completed, setCompleted] = React.useState<ReadonlySet<number>>(new Set());
  const [rect, setRect] = React.useState<DOMRect | null>(null);
  const [targetVisible, setTargetVisible] = React.useState(true);
  const [hint, setHint] = React.useState("");
  const [actionProgress, setActionProgress] = React.useState(0);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const current = STEPS[step];
  // Never trap the player: if the highlighted element is not on
  // screen (collapsed panel, layout change), Next stays enabled.
  const gated = Boolean(current.action) && !completed.has(step) && targetVisible;
  const waitSatisfied =
    current.waitFor === "turn2"
      ? (battleState?.turnCount ?? 1) >= 2
      : current.waitFor === "win"
        ? battleState !== undefined && battleState.playerCoins >= battleState.coinsToWin
        : true;
  const waiting = Boolean(current.waitFor) && !completed.has(step) && !waitSatisfied;

  const finish = () => { markTutorialDone(); onClose(); };

  const advanceFromAction = React.useCallback(() => {
    const needed = STEPS[step].actionCount ?? 1;
    if (actionProgress + 1 < needed) {
      setActionProgress(actionProgress + 1);
      setHint("");
      return;
    }
    setCompleted((prev) => new Set(prev).add(step));
    setHint("");
    setActionProgress(0);
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  }, [step, actionProgress]);

  // Wait steps advance on their own when the game catches up
  // (turn 2 programming starts, or the winning coin lands). The
  // final win step stays put and enables its finish button.
  React.useEffect(() => {
    if (!current.waitFor || completed.has(step) || !waitSatisfied) return;
    setCompleted((prev) => new Set(prev).add(step));
    setHint("");
    setActionProgress(0);
    if (step < STEPS.length - 1) setStep(step + 1);
  }, [current.waitFor, completed, step, waitSatisfied]);

  // Spotlight tracking: follow the target through scroll/resize/layout.
  // Only the spotlight ring moves; nothing here scrolls the page or
  // shifts layout, and state only changes when the rect actually does.
  React.useEffect(() => {
    if (!current.target) { setRect(null); setTargetVisible(true); return; }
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
  }, [current.target, step]);

  // Focus: the gated element itself for keyboard players (Enter/Space
  // performs the action), otherwise the step heading.
  React.useEffect(() => {
    const el = current.target ? visibleTarget(current.target) : null;
    if (el && current.action && el.tagName === "BUTTON") {
      // No scrollIntoView: the tutorial must not move the page or
      // any UI element the player is looking at.
      el.focus({ preventScroll: true });
    } else {
      headingRef.current?.focus({ preventScroll: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // Gating: only the highlighted element's action advances. Clicks on
  // other tutorial targets are ignored (with a hint) so the player
  // cannot, say, lock the program before the lock step.
  React.useEffect(() => {
    if (!current.action) return;
    const onClick = (e: MouseEvent) => {
      const targetEl = (e.target as HTMLElement).closest?.("[data-tutorial-target]");
      if (!targetEl) return;
      if (targetEl.getAttribute("data-tutorial-target") === current.target) {
        // Let the element's own handler run, then advance.
        window.setTimeout(advanceFromAction, 0);
      } else {
        e.preventDefault();
        e.stopPropagation();
        setHint(`Not yet. ${current.action} to continue.`);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const targetEl = (e.target as HTMLElement).closest?.("[data-tutorial-target]");
      if (targetEl?.getAttribute("data-tutorial-target") === current.target) {
        // Board tiles select on Enter/Space without a DOM click.
        if (current.target === "board") window.setTimeout(advanceFromAction, 0);
      }
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [current.action, current.target, advanceFromAction]);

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
        className={`fixed inset-x-0 z-[80] flex justify-center p-3 pointer-events-none ${
          // Fixed placement per step, decided by where the target
          // lives (program controls are at the bottom, so their
          // steps put the card on top). The card never flips sides
          // mid-step as layout shifts under it.
          current.target &&
          ["cmd-move", "cmd-left", "special-shield", "lock-program", "program-toggle"].includes(current.target)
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
            Tutorial {step + 1} of {STEPS.length}
          </p>
          <h2
            id="tutorial-title"
            ref={headingRef}
            tabIndex={-1}
            className="mt-1 text-lg font-black text-slate-100 outline-none"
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
                : completed.has(step)
                  ? "Done. Press Next to continue."
                  : "Press Next to continue."}
            </p>
          )}
          {current.waitFor && (
            <p className="mt-2 text-xs font-black uppercase tracking-widest text-cyan-300" role="status">
              {waiting
                ? current.waitFor === "win"
                  ? "Waiting for the winning move to run..."
                  : "Waiting for turn 2 to start..."
                : "Done."}
            </p>
          )}
          {hint && (
            <p className="mt-1 text-xs font-bold text-amber-300" role="alert">
              {hint}
            </p>
          )}
          <div className="mt-3 flex items-center justify-between gap-2">
            <button type="button" onClick={finish} className="min-h-[44px] rounded px-3 text-xs font-bold uppercase tracking-widest text-slate-400 hover:text-slate-200">
              Skip
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setHint(""); setActionProgress(0); setStep(Math.max(0, step - 1)); }}
                disabled={step === 0}
                className="min-h-[44px] rounded border border-slate-600 px-4 text-xs font-black uppercase tracking-widest text-slate-200 disabled:opacity-40"
              >
                Back
              </button>
              {step < STEPS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => { setHint(""); setActionProgress(0); setStep(step + 1); }}
                  disabled={gated || waiting}
                  aria-describedby={gated ? "tutorial-gate-hint" : undefined}
                  className="min-h-[44px] rounded bg-cyan-500 px-4 text-xs font-black uppercase tracking-widest text-slate-950 disabled:opacity-40"
                >
                  Next
                </button>
              ) : (
                <button type="button" onClick={finish} disabled={waiting} className="min-h-[44px] rounded bg-cyan-500 px-4 text-xs font-black uppercase tracking-widest text-slate-950 disabled:opacity-40">
                  Start playing
                </button>
              )}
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
