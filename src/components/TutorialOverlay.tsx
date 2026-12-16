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
  "&enabledHazards=CONVEYOR,ROTATOR,INSTANT_ROTATOR,PUSHER,SLICK,SHOCK,SCRAMBLER,MAGNET,WARP,COIN_SPAWNER" +
  "&specialMoves=SHOOT,SHIELD,MINE,LASER,BLAST";

const STEPS: { title: string; body: string }[] = [
  { title: "Welcome to Robits", body: "This is a practice game against 2 bots with every special and hazard switched on. Use Next and Back to walk through the basics, or Skip any time and just play." },
  { title: "The board", body: "Your robot is on the grid with the bots. Tap any tile to inspect what is there: robots, coins, hazards, mines, and bullets. Walls block movement." },
  { title: "Coins and winning", body: "Drive over coins to collect them. First robot to reach the coin target (10 here) wins. Coin spawners make new coins on a schedule; tap one to see its countdown." },
  { title: "Programming buffer", body: "Each turn you queue commands in the buffer: forward, turn left, turn right, stay, plus specials. You are planning blind, so picture where every robot will end up. Clear Buffer empties the queue." },
  { title: "Specials", body: "Shoot fires a bullet that advances each round. Shield blocks one hit. Mine waits on your tile. Laser hits everyone in a line instantly. Blast shocks all 8 tiles around you and drains a slot. Hits cost coins." },
  { title: "Hazards", body: "Conveyors and pushers move you, rotators turn you, oil slicks double a move, shock skips a command, scramblers randomize facing, magnets pull you in, and warps teleport. Open Intel in the menu for the full list." },
  { title: "Lock program", body: "When your buffer looks right, press Lock Program. In multiplayer everyone programs at the same time, so nobody sees your plan until it runs." },
  { title: "Playback", body: "Execution is interleaved: everyone's first move runs, then everyone's second, and so on. Watch collisions, hazards, and specials resolve step by step, then program the next turn." },
  { title: "You are ready", body: "Collect coins, dodge hazards, and out-predict the bots. Finish to start playing this tutorial game, or exit any time from the board toolbar." },
];

export const TutorialOverlay: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [step, setStep] = React.useState(0);
  const finish = () => { markTutorialDone(); onClose(); };
  const current = STEPS[step];
  return (
    <div className="fixed inset-x-0 bottom-0 z-[80] flex justify-center p-3 pointer-events-none">
      <section
        role="dialog"
        aria-modal="false"
        aria-labelledby="tutorial-title"
        aria-describedby="tutorial-body"
        className="pointer-events-auto w-full max-w-lg rounded-2xl border border-cyan-500/50 bg-slate-950/95 p-4 shadow-2xl backdrop-blur"
      >
        <p className="text-[10px] font-black uppercase tracking-widest text-cyan-400">
          Tutorial {step + 1} of {STEPS.length}
        </p>
        <h2 id="tutorial-title" className="mt-1 text-lg font-black text-slate-100">{current.title}</h2>
        <p id="tutorial-body" className="mt-1 text-sm text-slate-300" aria-live="polite">{current.body}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button type="button" onClick={finish} className="min-h-[44px] rounded px-3 text-xs font-bold uppercase tracking-widest text-slate-400 hover:text-slate-200">
            Skip
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep(Math.max(0, step - 1))}
              disabled={step === 0}
              className="min-h-[44px] rounded border border-slate-600 px-4 text-xs font-black uppercase tracking-widest text-slate-200 disabled:opacity-40"
            >
              Back
            </button>
            {step < STEPS.length - 1 ? (
              <button type="button" onClick={() => setStep(step + 1)} className="min-h-[44px] rounded bg-cyan-500 px-4 text-xs font-black uppercase tracking-widest text-slate-950">
                Next
              </button>
            ) : (
              <button type="button" onClick={finish} className="min-h-[44px] rounded bg-cyan-500 px-4 text-xs font-black uppercase tracking-widest text-slate-950">
                Start playing
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
