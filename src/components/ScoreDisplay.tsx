import React from "react";
import {
  Coins,
  Lock,
  ArrowUp,
  RotateCcw,
  RotateCw,
  Circle,
  Crosshair,
  Shield,
  Bomb,
  Zap,
  CircleDot,
} from "lucide-react";
import { BattleState, Command, CommandType } from "../types";
import { COINS_TO_WIN, getColorHex } from "../game/utils";
import PlayerCard from "./PlayerCard";
import UserAvatar from "./UserAvatar";
import PlayerTags from "./PlayerTags";

interface ScoreDisplayProps {
  battle: BattleState;
  playerLockStatus?: any[];
  activePlayerId?: string;
  programmedMoves?: Record<string, Command[]>;
  currentCommandIndex?: number;
  completedPlayerIds?: string[];
  executedMoveCounts?: Record<string, number>;
  linkProfiles?: boolean;
  /** "stacked" puts one full-width card per row (desktop sidebar).
   * "list" is the Players panel: one compact full-width row per
   * player, tapping a row centers the board on that player.
   * "rail" is the desktop pinned strip: compact player chips in
   * one row (up to five players) or two rows (six or more). */
  variant?: "rows" | "stacked" | "list" | "rail";
  onSelectPlayer?: (robot: BattleState["playerRobot"]) => void;
}

const ScoreDisplay: React.FC<ScoreDisplayProps> = ({
  battle,
  playerLockStatus,
  activePlayerId,
  programmedMoves,
  currentCommandIndex = -1,
  completedPlayerIds = [],
  executedMoveCounts = {},
  linkProfiles = false,
  variant = "rows",
  onSelectPlayer,
}) => {
  const coinsToWin = battle.coinsToWin || COINS_TO_WIN;
  const getLockInfo = (robotId: string) => {
    return playerLockStatus?.find((s) => s.playerId === robotId);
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
      case CommandType.SHOOT:
        return <Crosshair size={size} className={className} />;
      case CommandType.SHIELD:
        return <Shield size={size} className={className} />;
      case CommandType.BLAST:
        return <Bomb size={size} className={className} />;
      case CommandType.MINE:
        return <CircleDot size={size} className={className} />;
      case CommandType.LASER:
      case CommandType.CARD_LASER:
        return <Zap size={size} className={className} />;
      default:
        return null;
    }
  };

  const renderMoves = (robotId: string) => {
    // Always reserve the moves-row height, even outside playback:
    // rendering it only during EXECUTION grew the score bar and
    // shrank the board grid below it between play states.
    const reserved = <div className="w-full h-4 lg:h-3" aria-hidden="true" />;
    if (battle.phase !== "EXECUTION" || !programmedMoves) return reserved;

    const progMovesObj = Array.isArray(programmedMoves) ? {} : programmedMoves;
    const moves = (progMovesObj as Record<string, Command[]>)[robotId];

    if (!moves || !Array.isArray(moves) || moves.length === 0) return reserved;

    const isActiveRobot = robotId === activePlayerId;
    const isCompleted = completedPlayerIds.includes(robotId);

    return (
      <div className="w-full">
        {/* Desktop: Full move list */}
        {!isActiveRobot && (
          <div className="hidden md:block text-center text-[9px] font-black text-slate-400 uppercase tracking-wider" aria-label={`Next move: move ${(executedMoveCounts[robotId] ?? 0) + 1}`}>
            Move {(executedMoveCounts[robotId] ?? 0) + 1}
          </div>
        )}
        <div className={`${isActiveRobot ? "hidden md:flex" : "hidden"} justify-center flex-wrap gap-0.5 max-w-full px-0.5`}>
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
                    ? "bg-slate-800 border-slate-700 text-slate-400"
                    : "bg-slate-950 border-slate-800 text-white"
                }`}
              >
                <CommandIcon type={move.type} size={10} />
              </div>
            );
          })}
        </div>

        {/* Mobile: Active move with context */}
        <div className="flex md:hidden justify-center items-center h-4 gap-1.5">
          {isActiveRobot && currentCommandIndex >= 0 ? (
            <>
              {/* Previous Move */}
              <div className="text-slate-300 scale-75">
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
              <div className="text-white scale-75">
                {currentCommandIndex < moves.length - 1 ? (
                  <CommandIcon type={moves[currentCommandIndex + 1].type} size={10} />
                ) : (
                  <div className="w-2.5" />
                )}
              </div>
            </>
          ) : (
            <div className="text-[9px] font-black text-slate-400 uppercase tracking-wider" aria-label={`Next move: move ${(executedMoveCounts[robotId] ?? 0) + 1}`}>
              Move {(executedMoveCounts[robotId] ?? 0) + 1}
            </div>
          )}
        </div>
      </div>
    );
  };

  const robots = [battle.playerRobot, ...battle.enemies];

  if (variant === "rail") {
    const columns = robots.length <= 5 ? Math.max(1, robots.length) : Math.ceil(robots.length / 2);
    const rankLabel = (coins: number) => {
      const rank = 1 + robots.filter((r) => r.coins > coins).length;
      return `${rank}${rank % 100 >= 11 && rank % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][Math.min(rank % 10, 4)] ?? "th"}`;
    };
    return (
      <div
        data-tutorial-target="players"
        data-testid="desktop-players"
        role="group"
        aria-label="Players"
        className="grid w-full gap-1"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {robots.map((robot) => {
          const locked = Boolean(getLockInfo(robot.id));
          return (
            <button
              key={robot.id}
              type="button"
              data-testid={`player-row-${robot.id}`}
              data-tutorial-target={`player-${robot.id}`}
              onClick={() => onSelectPlayer?.(robot)}
              title={`Center view on ${robot.name}`}
              className={`flex min-h-11 min-w-0 items-center gap-1.5 rounded-md border-b-4 bg-slate-900 px-1.5 py-1 text-left transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${robot.id === activePlayerId ? "animate-pulse" : ""}`}
              style={{ borderBottomColor: getColorHex(robot.color), ...getActiveStyles(robot.id, robot.color) }}
            >
              <UserAvatar username={robot.name} robotShape={robot.robotShape} patternPreset={robot.patternPreset} patternScale={robot.patternScale} patternBg={robot.patternBg} patternFg={robot.patternFg} color={robot.color} sizeClass={robots.length > 5 ? "h-6 w-6 shrink-0" : "h-7 w-7 shrink-0"} />
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="flex min-w-0 items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-100">
                  <span className="truncate">{robot.name}</span>
                  <PlayerTags isHost={robot.role === 'PLAYER_1'} isBot={robot.isBot} name={robot.name} />
                  {locked ? <Lock size={11} className="shrink-0 text-emerald-400" aria-hidden="true" /> : null}
                </span>
                <span className="flex items-center gap-1 text-[11px] font-bold text-slate-300">
                  <span>{rankLabel(robot.coins)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{robot.coins}/{coinsToWin}</span>
                  <Coins size={11} aria-hidden="true" />
                </span>
              </span>
              <span className="sr-only">, {rankLabel(robot.coins)} place, {robot.coins} of {coinsToWin} coins{locked ? ", locked in" : ""}. Center view on {robot.name}</span>
            </button>
          );
        })}
      </div>
    );
  }

  if (variant === "list") {
    return (
      <div data-tutorial-target="players" data-testid="score-display-list" className="flex w-full flex-col gap-1">
        {robots.map((robot) => (
          <button
            key={robot.id}
            type="button"
            data-testid={`player-row-${robot.id}`}
            data-tutorial-target={`player-${robot.id}`}
            onClick={() => onSelectPlayer?.(robot)}
            className={`flex h-12 w-full items-center justify-between gap-2 rounded-md border-b-4 bg-slate-900 px-2 text-left transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${robot.id === activePlayerId ? "animate-pulse" : ""}`}
            style={{ borderBottomColor: getColorHex(robot.color), ...getActiveStyles(robot.id, robot.color) }}
          >
            <span className="flex min-w-0 items-center gap-2">
              <UserAvatar username={robot.name} robotShape={robot.robotShape} patternPreset={robot.patternPreset} patternScale={robot.patternScale} patternBg={robot.patternBg} patternFg={robot.patternFg} color={robot.color} sizeClass="h-8 w-8" />
              <span className="flex min-w-0 items-center gap-1 text-sm font-bold uppercase tracking-wide text-slate-100">
                <span className="truncate">{robot.name}</span>
                <PlayerTags isHost={robot.role === 'PLAYER_1'} isBot={robot.isBot} name={robot.name} />
                {getLockInfo(robot.id) ? <Lock size={12} className="shrink-0 text-emerald-400" aria-label="Locked in" /> : null}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-sm font-bold text-slate-100">
              <span>{robot.coins}/{coinsToWin}</span>
              <Coins size={14} aria-hidden="true" />
            </span>
            <span className="sr-only">, Center view on {robot.name}, {robot.coins} of {coinsToWin} coins</span>
          </button>
        ))}
      </div>
    );
  }

  // Mobile rows variant: 3 per row. Desktop uses stacked.
  const rowCount = variant === "stacked" ? robots.length : Math.max(1, Math.ceil(robots.length / 3));
  const rows: (typeof robots)[] = [];
  let cursor = 0;
  for (let row = 0; row < rowCount; row++) {
    const size = variant === "stacked" ? 1 : Math.min(3, robots.length - cursor);
    rows.push(robots.slice(cursor, cursor + size));
    cursor += size;
  }

  const renderRobot = (robot: (typeof robots)[number]) => (
    <div
      key={robot.id}
      className={`bg-slate-900 border-b-4 px-1 py-1.5 lg:px-2 lg:py-1 rounded-t-md relative group transition-all duration-300 flex items-center justify-center min-w-0 ${"flex-1 basis-0"} ${
        robot.id === activePlayerId ? "animate-pulse" : ""
      }`}
      style={{
        borderBottomColor: getColorHex(robot.color),
        ...getActiveStyles(robot.id, robot.color),
      }}
    >
      {getLockInfo(robot.id) && (
        <div className="absolute top-0.5 right-0.5 text-emerald-500">
          <Lock size={8} className="md:w-[10px] md:h-[10px]" />
          <div className="absolute hidden group-hover:block z-[70] bottom-full right-0 mb-2 w-32 bg-slate-900 border border-emerald-500/50 p-2 rounded text-[8px] text-emerald-400 font-bold leading-tight shadow-2xl">
            SIGNAL ENCRYPTED
            <br />
            <span className="text-slate-500 uppercase">Timestamp:</span>
            <br />
            {getLockInfo(robot.id).lockedAt ? new Date(getLockInfo(robot.id).lockedAt).toLocaleString() : "Unknown"}
          </div>
        </div>
      )}
      <PlayerCard
        username={robot.name}
        robotShape={robot.robotShape}
        patternPreset={robot.patternPreset}
        patternScale={robot.patternScale}
        patternBg={robot.patternBg}
        patternFg={robot.patternFg}
        color={robot.color}
        isHost={robot.role === 'PLAYER_1'}
        isBot={robot.isBot}
        avatarSizeClass="h-7 w-7 lg:h-5 lg:w-5"
        avatarWrapperClassName="h-10 lg:h-10"
        linkProfile={linkProfiles}
        nameClassName="h-5 min-h-5! text-[11px] lg:text-[11px] tracking-tighter uppercase leading-none text-slate-100"
        centerContent
      >
        <span className="flex h-5 items-center justify-center gap-1 text-xs lg:text-sm font-bold leading-none">
          <span>{robot.coins}/{coinsToWin}</span>
          <Coins size={11} className="md:w-3 md:h-3" aria-hidden="true" />
          {getLockInfo(robot.id) ? <span className="text-[8px] uppercase text-emerald-400">Locked</span> : null}
        </span>
        {renderMoves(robot.id)}
      </PlayerCard>
    </div>
  );

  return (
    <div data-tutorial-target="players" data-testid={variant === "stacked" ? "score-display-stacked" : "score-display"} className="flex w-full flex-col gap-0.5 md:gap-1 flex-shrink-0">
      {rows.map((row, rowIndex) => (
        <div
          key={rowIndex}
          className="flex w-full items-stretch justify-stretch gap-0.5 md:gap-1"
        >
          {row.map(renderRobot)}
        </div>
      ))}
    </div>
  );
};

export default ScoreDisplay;
