import React from "react";
import { Coins } from "lucide-react";
import { BattleState } from "../../types"; // Assuming types.ts is at the root of src, adjust if needed

interface ScoreDisplayProps {
  battle: BattleState;
}

const ScoreDisplay: React.FC<ScoreDisplayProps> = ({ battle }) => {
  const getColorHex = (color: string) => {
    switch (color) {
      case "cyan": return "#06b6d4";
      case "fuchsia": return "#e879f9";
      case "orange": return "#fb923c";
      case "purple": return "#a855f7";
      default: return color;
    }
  };

  return (
    <div className="grid grid-cols-4 gap-1 flex-shrink-0">
      <div 
        className="bg-slate-900 border-b-2 p-1 rounded-t-md text-center"
        style={{ borderBottomColor: getColorHex(battle.playerRobot.color) }}
      >
        <div 
          className="text-[12px] font-bold tracking-tighter uppercase leading-none mb-1"
          style={{ color: getColorHex(battle.playerRobot.color) }}
        >
          <span className="font-orbitron text-[13px] mr-1">
            {battle.playerRobot.name.charAt(0).toUpperCase()}
          </span>
          {battle.playerRobot.name}
        </div>
        <div className="text-base font-bold flex items-center justify-center gap-1 leading-none">
          <Coins size={12} /> {battle.playerRobot.coins}
        </div>
      </div>
      {battle.enemies.map((enemy) => (
        <div
          key={enemy.id}
          className={`bg-slate-900 border-b-2 p-1 rounded-t-md text-center`}
          style={{ borderBottomColor: getColorHex(enemy.color) }}
        >
          <div
            className={`text-[12px] font-bold tracking-tighter uppercase leading-none mb-1`}
            style={{ color: getColorHex(enemy.color) }}
          >
            <span className="font-orbitron text-[13px] mr-1">
              {enemy.name.charAt(0).toUpperCase()}
            </span>
            {enemy.name}
          </div>
          <div className="text-base font-bold flex items-center justify-center gap-1 leading-none">
            <Coins size={12} /> {enemy.coins}
          </div>
        </div>
      ))}
    </div>
  );
};

export default ScoreDisplay;
