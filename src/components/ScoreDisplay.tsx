import React from "react";
import {
  Coins,
  Lock,
  ArrowUp,
  RotateCcw,
  RotateCw,
  Circle,
} from "lucide-react";
import { BattleState, Command, CommandType } from "../types";
import { COINS_TO_WIN, getColorHex } from "../game/utils";
import ProfileLink from "./ProfileLink";
import { robotBackgroundStyle, resolveRobotBackground } from "../profile/patterns";

interface ScoreDisplayProps {
  battle: BattleState;
  playerLockStatus?: any[];
  activePlayerId?: string;
  programmedMoves?: Record<string, Command[]>;
  currentCommandIndex?: number;
  completedPlayerIds?: string[];
  linkProfiles?: boolean;
}

const ScoreDisplay: React.FC<ScoreDisplayProps> = ({
  battle,
  playerLockStatus,
  activePlayerId,
  programmedMoves,
  currentCommandIndex = -1,
  completedPlayerIds = [],
  linkProfiles = false,
}) => {
  const coinsToWin = battle.coinsToWin || COINS_TO_WIN;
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

  // Pattern/avatar swatch replaces the initial when the player has
  // chosen one; decorative because the name is right next to it.
  const robotMark = (robot: { name: string; color: string; avatarUrl?: string | null; patternUrl?: string | null; patternPreset?: string | null }) => {
    if (resolveRobotBackground(robot).kind === "initials") {
      return (
        <span className="font-orbitron text-[11px] md:text-[13px] mr-0.5 md:mr-1" style={{ color: getColorHex(robot.color) }}>
          {getRobotSymbol(robot.name)}
        </span>
      );
    }
    return (
      <span
        aria-hidden="true"
        className="inline-block h-3.5 w-3.5 md:h-4 md:w-4 rounded-sm border border-slate-600 align-[-2px] mr-0.5 md:mr-1"
        style={robotBackgroundStyle(robot)}
      />
    );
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

  const CommandIcon: React.FC<{
    type: CommandType;
    size?: number;
    className?: string;
  }> = ({ type, size = 10, className }) => {
    switch (type) {
      case CommandType.MOVE_FORWARD:
        return <ArrowUp size={size} className={className} />;
      case CommandType.TURN_LEFT:
        return <RotateCcw size={size} className={className} />;
      case CommandType.TURN_RIGHT:
        return <RotateCw size={size} className={className} />;
      case CommandType.STAY:
        return <Circle size={size} className={className} />;
      default:
        return null;
    }
  };

  const renderMoves = (robotId: string) => {
    // Always reserve the moves-row height, even outside playback:
    // rendering it only during EXECUTION grew the score bar and
    // shrank the board grid below it between play states.
    const reserved = <div className="mt-1.5 pb-1 w-full h-6 md:h-5" aria-hidden="true" />;
    if (battle.phase !== "EXECUTION" || !programmedMoves) return reserved;

    const progMovesObj = Array.isArray(programmedMoves) ? {} : programmedMoves;
    const moves = (progMovesObj as Record<string, Command[]>)[robotId];

    if (!moves || !Array.isArray(moves) || moves.length === 0) return reserved;

    const isActiveRobot = robotId === activePlayerId;
    const isCompleted = completedPlayerIds.includes(robotId);

    return (
      <div className="mt-1.5 pb-1 w-full">
        {/* Desktop: Full move list */}
        <div className="hidden md:flex justify-center flex-wrap gap-0.5 max-w-full px-0.5">
          {moves.map((move, idx) => {
            let state: "executed" | "executing" | "pending" = "pending";
            if (isCompleted) state = "executed";
            else if (isActiveRobot) {
              if (idx < currentCommandIndex) state = "executed";
              else if (idx === currentCommandIndex) state = "executing";
            }

            return (
              <div
                key={move.id || idx}
                className={`p-0.5 rounded-sm border transition-all duration-300 flex-shrink-0 ${
                  state === "executing"
                    ? "bg-cyan-500 border-cyan-300 text-slate-950 scale-110 z-10 shadow-[0_0_8px_rgba(6,182,212,0.8)]"
                    : state === "executed"
                    ? "bg-slate-800 border-slate-700 text-slate-400 opacity-40"
                    : "bg-slate-950 border-slate-800 text-white"
                }`}
              >
                <CommandIcon type={move.type} size={10} />
              </div>
            );
          })}
        </div>

        {/* Mobile: Active move with context */}
        <div className="flex md:hidden justify-center items-center h-6 gap-1.5">
          {isActiveRobot && currentCommandIndex >= 0 ? (
            <>
              {/* Previous Move */}
              <div className="text-slate-300 opacity-40 scale-75">
                {currentCommandIndex > 0 ? (
                  <CommandIcon type={moves[currentCommandIndex - 1].type} size={10} />
                ) : (
                  <div className="w-2.5" />
                )}
              </div>
              
              {/* Current Move */}
              <div className="bg-cyan-500 text-slate-950 p-1 rounded border border-cyan-300 shadow-[0_0_12px_rgba(6,182,212,0.6)] z-10 scale-110">
                <CommandIcon type={moves[currentCommandIndex].type} size={12} />
              </div>

              {/* Next Move */}
              <div className="text-white opacity-40 scale-75">
                {currentCommandIndex < moves.length - 1 ? (
                  <CommandIcon type={moves[currentCommandIndex + 1].type} size={10} />
                ) : (
                  <div className="w-2.5" />
                )}
              </div>
            </>
          ) : isCompleted ? (
            <div className="text-[8px] font-black text-slate-600 uppercase tracking-tighter opacity-50">
              COMPLETE
            </div>
          ) : (
            <div className="flex gap-0.5 opacity-20">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="w-1 h-1 rounded-full bg-slate-500 animate-pulse" style={{ animationDelay: `${i * 200}ms` }} />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-wrap justify-center gap-0.5 md:gap-1 flex-shrink-0">
      <div
        className={`bg-slate-900 border-b-4 p-0.5 md:p-1 rounded-t-md text-center relative group transition-all duration-300 flex-1 min-w-[60px] max-w-[120px] ${
          battle.playerRobot.id === activePlayerId ? "animate-pulse" : ""
        }`}
        style={{
          borderBottomColor: getColorHex(battle.playerRobot.color),
          ...getActiveStyles(battle.playerRobot.id, battle.playerRobot.color),
        }}
      >
        {getLockInfo(battle.playerRobot.id) && (
          <div className="absolute top-0.5 right-0.5 text-emerald-500">
            <Lock size={8} className="md:w-[10px] md:h-[10px]" />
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
          className="text-[10px] md:text-[12px] font-bold tracking-tighter uppercase leading-none mb-0.5 md:mb-1 text-slate-100"
        >
          {robotMark(battle.playerRobot)}
          <span className="truncate inline-block max-w-[40px] md:max-w-none">
            {linkProfiles ? <ProfileLink username={battle.playerRobot.name} /> : battle.playerRobot.name}
          </span>
        </div>
        <div className="text-xs md:text-base font-bold flex items-center justify-center gap-0.5 md:gap-1 leading-none">
          <Coins size={10} className="md:w-3 md:h-3" /> {battle.playerRobot.coins}/{coinsToWin}
        </div>
        {renderMoves(battle.playerRobot.id)}
      </div>
      {battle.enemies.map((enemy) => (
        <div
          key={enemy.id}
          className={`bg-slate-900 border-b-4 p-0.5 md:p-1 rounded-t-md text-center relative group transition-all duration-300 flex-1 min-w-[60px] max-w-[120px] ${
            enemy.id === activePlayerId ? "animate-pulse" : ""
          }`}
          style={{
            borderBottomColor: getColorHex(enemy.color),
            ...getActiveStyles(enemy.id, enemy.color),
          }}
        >
          {getLockInfo(enemy.id) && (
            <div className="absolute top-0.5 right-0.5 text-emerald-500">
              <Lock size={8} className="md:w-[10px] md:h-[10px]" />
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
            className={`text-[10px] md:text-[12px] font-bold tracking-tighter uppercase leading-none mb-0.5 md:mb-1 text-slate-100`}
          >
            {robotMark(enemy)}
            <span className="truncate inline-block max-w-[40px] md:max-w-none">
              {linkProfiles ? <ProfileLink username={enemy.name} /> : enemy.name}
            </span>
          </div>
          <div className="text-xs md:text-base font-bold flex items-center justify-center gap-0.5 md:gap-1 leading-none">
            <Coins size={10} className="md:w-3 md:h-3" /> {enemy.coins}/{coinsToWin}
          </div>
          {renderMoves(enemy.id)}
        </div>
      ))}
    </div>
  );
};

export default ScoreDisplay;
