export function PhaseDisplay({ battle }) {
  return (
    <div className="bg-slate-900 border border-slate-800 p-2.5 rounded-md shadow-xl flex justify-between items-center px-1 flex-shrink-0">
      <div
        className={`text-[9px] font-bold tracking-widest ${
          battle.phase === "ENVIRONMENT"
            ? "text-fuchsia-400 animate-pulse"
            : "text-slate-500"
        }`}
      >
        PHASE: {battle.phase}
      </div>
      {battle.isThinking && (
        <div className="text-[9px] text-fuchsia-400 font-bold uppercase tracking-widest animate-pulse">
          Bots Syncing...
        </div>
      )}
    </div>
  );
}
