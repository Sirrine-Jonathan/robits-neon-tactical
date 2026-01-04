export function Log({ battle }) {
  return (
    <div className="text-xs text-slate-400 italic leading-tight">
      Sector unstable. {battle.coins.length} coins detected.
    </div>
  );
}
