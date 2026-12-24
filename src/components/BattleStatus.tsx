export function BattleStatus({ battle, gameName }) {
  if (!gameName && !battle.isThinking) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-10 z-40 flex justify-between items-center px-2 w-full">
      <div className="flex gap-2 sm:gap-4 items-center min-w-0 flex-wrap">
        {gameName && (
            <div className="hidden text-[9px] sm:text-[10px] lg:block font-black text-slate-400 tracking-widest uppercase border-r border-slate-700 pr-2 sm:pr-4 whitespace-normal break-words leading-tight">
                {gameName}
            </div>
        )}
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
