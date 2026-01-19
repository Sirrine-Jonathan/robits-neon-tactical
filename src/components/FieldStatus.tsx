import { User } from "lucide-react";
import { ROBOT_COLORS } from "../../constants";

const getColorHex = (color: string) => {
  if (!ROBOT_COLORS || !Array.isArray(ROBOT_COLORS)) return color;
  return ROBOT_COLORS.find(c => c.name === color)?.hex || color;
};

export function FieldStatus({ battle }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between border-b border-slate-800/50 pb-0.5">
        <span
          className="text-xs font-bold leading-none"
          style={{
            color: getColorHex(battle.playerRobot.color),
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
              color: getColorHex(e.color),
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
