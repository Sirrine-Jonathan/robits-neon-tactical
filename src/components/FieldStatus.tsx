import { User } from "lucide-react";

export function FieldStatus({ battle }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between border-b border-slate-800/50 pb-0.5">
        <span className="text-xs font-bold text-cyan-400 leading-none">
          {" "}
          {/* Increased font size */}
          ALPHA
        </span>
        <span className="text-[10px] text-slate-500 leading-none">
          {" "}
          {/* Increased font size */}[{battle.playerRobot.position.x},
          {battle.playerRobot.position.y}]
        </span>
      </div>
      {battle.enemies.map((e) => (
        <div
          key={e.id}
          className="flex items-center justify-between border-b border-slate-800/50 pb-0.5"
        >
          <span
            className="text-xs font-bold uppercase leading-none" // Increased font size
            style={{
              color:
                e.color === "fuchsia"
                  ? "#e879f9"
                  : e.color === "orange"
                  ? "#fb923c"
                  : "#a855f7",
            }}
          >
            {e.name}
          </span>
          <span className="text-[10px] text-slate-500 leading-none">
            {" "}
            {/* Increased font size */}[{e.position.x},{e.position.y}]
          </span>
        </div>
      ))}
    </div>
  );
}
