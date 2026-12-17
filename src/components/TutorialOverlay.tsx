import React from "react";

export const TUTORIAL_DONE_KEY = "robits_tutorial_done";
export const tutorialDone = () => {
  try { return localStorage.getItem(TUTORIAL_DONE_KEY) === "1"; } catch { return false; }
};
export const markTutorialDone = () => {
  try { localStorage.setItem(TUTORIAL_DONE_KEY, "1"); } catch {}
};
export const tutorialUrl = () =>
  "/arcade?tutorial=1&forceNew=true&botCount=2&gridSize=12&coinsToWin=10&turnSequencing=INTERLEAVED" +
  "&enabledHazards=CONVEYOR,INSTANT_ROTATOR,SLICK,SHOCK,MAGNET,WARP,COIN_SPAWNER" +
  "&specialMoves=SHOOT,SHIELD,MINE,LASER,BLAST";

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
}

const STEPS: TutorialStep[] = [
  {
    title: "Welcome to Robits",
    body: "This is a practice game against 2 bots with every special and hazard switched on. Each step highlights one thing to do; do it to move on, or Skip any time and just play.",
  },
  {
    title: "Inspect the board",
    body: "Your robot is on the grid with the bots, coins, and hazards. Tap any tile on the highlighted board to inspect what is there. Walls block movement, coin spawners make new coins on a schedule, and first to 10 coins wins.",
    target: "board",
    action: "Tap a tile on the board",
  },
  {
    title: "Queue a move",
    body: "Each turn you program a queue of commands, blind. Press the highlighted MOVE button to queue a step forward; the arrow in the buffer shows where you will actually travel.",
    target: "cmd-move",
    action: "Press MOVE",
  },
  {
    title: "Queue a turn",
    body: "Turning changes which way MOVE takes you. Press the highlighted LEFT button to queue a left turn after your move.",
    target: "cmd-left",
    action: "Press LEFT",
  },
  {
    title: "Add a special",
    body: "Specials ride in the same queue: Shoot, Shield, Mine, Laser, and Blast. Press the highlighted SHIELD button to queue a shield that blocks one hit this turn.",
    target: "special-shield",
    action: "Press SHIELD",
  },
  {
    title: "Watch the players",
    body: "The highlighted player cards show everyone's coin count and who has locked in. Execution is interleaved: everyone's first move runs, then everyone's second, and so on, so out-predict the bots. Hazards help and hurt: conveyors move you, slicks slide you with your momentum, magnets pull you once per turn, warps teleport.",
    target: "players",
  },
  {
    title: "Lock your program",
    body: "Your buffer is ready. Press the highlighted LOCK PROGRAM button to run the turn. In multiplayer everyone programs at the same time, so nobody sees your plan until it runs.",
    target: "lock-program",
    action: "Press LOCK PROGRAM",
  },
  {
    title: "You are ready",
    body: "That turn is executing. Collect coins, dodge hazards, and program the next turn when playback ends. Finish to keep playing this tutorial game.",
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

export const TutorialOverlay: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [step, setStep] = React.useState(0);
  const [completed, setCompleted] = React.useState<ReadonlySet<number>>(new Set());
  const [rect, setRect] = React.useState<DOMRect | null>(null);
  const [targetVisible, setTargetVisible] = React.useState(true);
  const [hint, setHint] = React.useState("");
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const current = STEPS[step];
  // Never trap the player: if the highlighted element is not on
  // screen (collapsed panel, layout change), Next stays enabled.
  const gated = Boolean(current.action) && !completed.has(step) && targetVisible;

  const finish = () => { markTutorialDone(); onClose(); };

  const advanceFromAction = React.useCallback(() => {
    setCompleted((prev) => new Set(prev).add(step));
    setHint("");
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  }, [step]);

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
          ["cmd-move", "cmd-left", "special-shield", "lock-program"].includes(current.target)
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
                ? `Your move: ${current.action}`
                : completed.has(step)
                  ? "Done. Press Next to continue."
                  : "Press Next to continue."}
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
                onClick={() => { setHint(""); setStep(Math.max(0, step - 1)); }}
                disabled={step === 0}
                className="min-h-[44px] rounded border border-slate-600 px-4 text-xs font-black uppercase tracking-widest text-slate-200 disabled:opacity-40"
              >
                Back
              </button>
              {step < STEPS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => { setHint(""); setStep(step + 1); }}
                  disabled={gated}
                  aria-describedby={gated ? "tutorial-gate-hint" : undefined}
                  className="min-h-[44px] rounded bg-cyan-500 px-4 text-xs font-black uppercase tracking-widest text-slate-950 disabled:opacity-40"
                >
                  Next
                </button>
              ) : (
                <button type="button" onClick={finish} className="min-h-[44px] rounded bg-cyan-500 px-4 text-xs font-black uppercase tracking-widest text-slate-950">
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
