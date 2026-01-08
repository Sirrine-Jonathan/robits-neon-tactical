import { User } from "lucide-react";

export function FieldStatus({ battle }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between border-b border-slate-800/50 pb-0.5">
        <span
          className="text-xs font-bold leading-none"
          style={{
            color:
              battle.playerRobot.color === "cyan"
                ? "#06b6d4"
                : battle.playerRobot.color === "fuchsia"
                ? "#e879f9"
                : battle.playerRobot.color === "orange"
                ? "#fb923c"
                : battle.playerRobot.color === "purple"
                ? "#a855f7"
                : battle.playerRobot.color,
          }}
        >
          {battle.playerRobot.name}
        </span>
        <span
          data-testid={`pos-${battle.playerRobot.id}`}
          className="text-[10px] text-slate-500 leading-none"
        >
          [{battle.playerRobot.position.x},{battle.playerRobot.position.y}]
        </span>
      </div>
      {battle.enemies.map((e) => (
        <div
          key={e.id}
          className="flex items-center justify-between border-b border-slate-800/50 pb-0.5"
        >
          <span
            data-testid={`pos-${e.id}`}
            className="text-xs font-bold uppercase leading-none"
            style={{
              color:
                e.color === "cyan"
                  ? "#06b6d4"
                  : e.color === "fuchsia"
                  ? "#e879f9"
                  : e.color === "orange"
                  ? "#fb923c"
                  : "#a855f7",
            }}
          >
            {e.name}
          </span>
          <span
            data-testid={`pos-${e.id}`}
            className="text-[10px] text-slate-500 leading-none"
          >
            [{e.position.x},{e.position.y}]
          </span>
        </div>
      ))}
    </div>
  );
}
