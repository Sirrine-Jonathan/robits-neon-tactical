export function BattleStatus({ battle }) {
  return (
    <div className="flex justify-between items-center px-1 flex-shrink-0">
      <div
        className={`text-[9px] font-bold tracking-widest ${
          // Increased font size
          battle.phase === "ENVIRONMENT"
            ? "text-fuchsia-400 animate-pulse"
            : "text-slate-500"
        }`}
      >
        PHASE: {battle.phase}
      </div>
      {battle.isThinking && (
        <div className="text-[9px] text-fuchsia-400 font-bold uppercase tracking-widest animate-pulse">
          {" "}
          {/* Increased font size */}
          Bots Syncing...
        </div>
      )}
    </div>
  );
}
