import React from "react";
import { Coins } from "lucide-react";
import { BattleState } from "../../types"; // Assuming types.ts is at the root of src, adjust if needed

interface ScoreDisplayProps {
  battle: BattleState;
}

const ScoreDisplay: React.FC<ScoreDisplayProps> = ({ battle }) => {
  return (
    <div className="grid grid-cols-4 gap-1 flex-shrink-0">
      <div className="bg-slate-900 border-b-2 border-cyan-500 p-1 rounded-t-md text-center">
        <div className="text-[12px] text-cyan-400 font-bold tracking-tighter uppercase leading-none mb-1">
          <span className="font-orbitron text-[13px] mr-1">α</span>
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
          style={{
            borderBottomColor:
              enemy.color === "fuchsia"
                ? "#e879f9"
                : enemy.color === "orange"
                ? "#fb923c"
                : "#a855f7",
          }}
        >
          <div
            className={`text-[12px] font-bold tracking-tighter uppercase leading-none mb-1`}
            style={{
              color:
                enemy.color === "fuchsia"
                  ? "#e879f9"
                  : enemy.color === "orange"
                  ? "#fb923c"
                  : "#a855f7",
            }}
          >
            <span className="font-orbitron text-[13px] mr-1">
              {enemy.name === "SIGMA"
                ? "Σ"
                : enemy.name === "OMEGA"
                ? "Ω"
                : "Δ"}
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
