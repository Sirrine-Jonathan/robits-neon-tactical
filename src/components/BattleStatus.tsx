export function BattleStatus({ battle, gameName }) {
  return (
    <div className="flex justify-between items-center px-2 lg:px-3 py-0.5 lg:py-0 flex-shrink-0 w-full">
      <div className="flex gap-2 sm:gap-4 items-center min-w-0">
        {gameName && (
            <div className="text-[9px] font-black text-slate-400 tracking-widest uppercase border-r border-slate-700 pr-4 truncate max-w-[72px] sm:max-w-[100px] md:max-w-xs">
                {gameName}
            </div>
        )}
        <div className="text-[9px] font-black text-cyan-400 tracking-widest uppercase">
          TURN: {battle.turnCount}
        </div>
        <div
          className={`text-[9px] font-bold tracking-widest ${
            battle.phase === "ENVIRONMENT"
              ? "text-fuchsia-400 animate-pulse"
              : "text-slate-500"
          }`}
        >
          PHASE: {battle.phase === "WAITING" ? "WAITING FOR PLAYERS" : battle.phase}
        </div>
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
