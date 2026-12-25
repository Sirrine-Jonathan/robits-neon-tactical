export function BattleStatus({ battle }) {
  if (!battle.isThinking) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[calc(3.25rem+env(safe-area-inset-top))] z-40 flex justify-end items-center px-2 w-full">
      <div className="text-[9px] text-fuchsia-400 font-bold uppercase tracking-widest animate-pulse">
        Bots Syncing...
      </div>
    </div>
  );
}
