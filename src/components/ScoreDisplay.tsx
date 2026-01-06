import React from "react";
import { Coins, Lock } from "lucide-react";
import { BattleState } from "../../types"; // Assuming types.ts is at the root of src, adjust if needed

interface ScoreDisplayProps {
  battle: BattleState;
  playerLockStatus?: any[];
  activePlayerId?: string;
}

const ScoreDisplay: React.FC<ScoreDisplayProps> = ({
  battle,
  playerLockStatus,
  activePlayerId,
}) => {
  const getColorHex = (color: string) => {
    switch (color) {
      case "cyan":
        return "#06b6d4";
      case "fuchsia":
        return "#e879f9";
      case "orange":
        return "#fb923c";
      case "purple":
        return "#a855f7";
      default:
        return color;
    }
  };

  const getLockInfo = (robotId: string) => {
    return playerLockStatus?.find((s) => s.playerId === robotId);
  };

  const getRobotSymbol = (name: string) => {
    const n = name.toUpperCase();
    if (n === "SIGMA") return "Σ";
    if (n === "OMEGA") return "Ω";
    if (n === "DELTA") return "Δ";
    if (n === "ALPHA") return "α";
    return name.charAt(0).toUpperCase();
  };

  const getActiveStyles = (robotId: string, color: string) => {
    if (robotId !== activePlayerId) return {};
    const hex = getColorHex(color);
    return {
      backgroundColor: `${hex}20`,
      boxShadow: `0 0 20px ${hex}40, inset 0 0 15px ${hex}30`,
      borderTopColor: hex,
      borderLeftColor: hex,
      borderRightColor: hex,
      borderBottomWidth: "4px",
    };
  };

  return (
    <div className="grid grid-cols-4 gap-1 flex-shrink-0">
      <div
        className={`bg-slate-900 border-b-4 p-1 rounded-t-md text-center relative group transition-all duration-300 ${
          battle.playerRobot.id === activePlayerId ? "animate-pulse" : ""
        }`}
        style={{
          borderBottomColor: getColorHex(battle.playerRobot.color),
          ...getActiveStyles(battle.playerRobot.id, battle.playerRobot.color),
        }}
      >
        {getLockInfo(battle.playerRobot.id) && (
          <div className="absolute top-1 right-1 text-emerald-500">
            <Lock size={10} />
            <div className="absolute hidden group-hover:block z-[70] bottom-full right-0 mb-2 w-32 bg-slate-900 border border-emerald-500/50 p-2 rounded text-[8px] text-emerald-400 font-bold leading-tight shadow-2xl">
              SIGNAL ENCRYPTED
              <br />
              <span className="text-slate-500 uppercase">Timestamp:</span>
              <br />
              {new Date(
                getLockInfo(battle.playerRobot.id).lockedAt
              ).toLocaleString()}
            </div>
          </div>
        )}
        <div
          className="text-[12px] font-bold tracking-tighter uppercase leading-none mb-1"
          style={{ color: getColorHex(battle.playerRobot.color) }}
        >
          <span className="font-orbitron text-[13px] mr-1">
            {getRobotSymbol(battle.playerRobot.name)}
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
          className={`bg-slate-900 border-b-4 p-1 rounded-t-md text-center relative group transition-all duration-300 ${
            enemy.id === activePlayerId ? "animate-pulse" : ""
          }`}
          style={{
            borderBottomColor: getColorHex(enemy.color),
            ...getActiveStyles(enemy.id, enemy.color),
          }}
        >
          {getLockInfo(enemy.id) && (
            <div className="absolute top-1 right-1 text-emerald-500">
              <Lock size={10} />
              <div className="absolute hidden group-hover:block z-[70] bottom-full right-0 mb-2 w-32 bg-slate-900 border border-emerald-500/50 p-2 rounded text-[8px] text-emerald-400 font-bold leading-tight shadow-2xl">
                SIGNAL ENCRYPTED
                <br />
                <span className="text-slate-500 uppercase">Timestamp:</span>
                <br />
                {new Date(getLockInfo(enemy.id).lockedAt).toLocaleString()}
              </div>
            </div>
          )}
          <div
            className={`text-[12px] font-bold tracking-tighter uppercase leading-none mb-1`}
            style={{ color: getColorHex(enemy.color) }}
          >
            <span className="font-orbitron text-[13px] mr-1">
              {getRobotSymbol(enemy.name)}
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
