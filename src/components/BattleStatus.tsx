export function BattleStatus({ battle, gameName }) {
  return (
    <div className="flex justify-between items-center px-3 flex-shrink-0 w-full">
      <div className="flex gap-4 items-center">
        {gameName && (
            <div className="text-[9px] font-black text-slate-400 tracking-widest uppercase border-r border-slate-700 pr-4 truncate max-w-[100px] md:max-w-xs hidden sm:block">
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
