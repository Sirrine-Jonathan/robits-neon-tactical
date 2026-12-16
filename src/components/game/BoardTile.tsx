import React from "react";
import { Position, RobotState, Hazard, TurnSequencingMode } from "../../types";
import { isSamePos, getColorHex } from "../../game/utils";
import { BrickWall, Coins } from "lucide-react";
import HazardIcon from "../HazardIcon";
import { getRobotSymbol, getTooltipPosition, getTileDescription } from "../../utils/gameUIUtils";
import RobotPiece from "../../profile/RobotPiece";

interface BoardTileProps {
  pos: Position;
  isPlayer: boolean;
  playerRobot: RobotState;
  enemyRobot?: RobotState;
  isWall: boolean;
  isCoin: boolean;
  hazardsOnTile: Hazard[];
  turnCount: number;
  turnSequencing?: TurnSequencingMode;
  robotVisualDegrees: Record<string, number>;
  coinEffects: { id: string; pos: Position }[];
  hasMine?: boolean;
  hasBullet?: boolean;
  activeTile: Position | null;
  onTileClick: (pos: Position) => void;
  tabIndex?: number;
  ariaLabel?: string;
  onFocus?: () => void;
  speechText?: string;
  /** Robot being slid by a magnet pull; overlay draws it in motion. */
  magnetPullRobotId?: string | null;
  /** Robots the overlay redraws above an effect (e.g. laser beam). */
  overlayRobotIds?: string[];
  /** Direction a stationary bullet on this tile is travelling. */
  bulletDirection?: number;
}

export const BoardTile: React.FC<BoardTileProps> = ({
  pos,
  isPlayer,
  playerRobot,
  enemyRobot,
  isWall,
  isCoin,
  hazardsOnTile,
  turnCount,
  turnSequencing,
  robotVisualDegrees,
  coinEffects,
  hasMine,
  hasBullet,
  activeTile,
  onTileClick,
  tabIndex = -1,
  ariaLabel,
  onFocus,
  speechText,
  magnetPullRobotId,
  overlayRobotIds,
  bulletDirection,
}) => {
  const { x, y } = pos;

  return (
    <div
      data-testid={`tile-${x}-${y}`}
      role="gridcell"
      tabIndex={tabIndex}
      aria-label={ariaLabel}
      aria-selected={!!activeTile && isSamePos(activeTile, pos)}
      onFocus={onFocus}
      onClick={() => onTileClick(pos)}
      className={`aspect-square rounded-sm border border-slate-800/10 bg-slate-950 flex items-center justify-center relative transition-all duration-300`}
    >
      {isWall && (
        <BrickWall
          size="70%"
          className="text-slate-400 fill-slate-800/50"
        />
      )}
      {isCoin && (
        <Coins
          size="50%"
          className="text-yellow-400 animate-pulse drop-shadow-[0_0_5px_rgba(250,204,21,0.5)]"
        />
      )}
      {hazardsOnTile.length > 0 && (
        <div className="opacity-70 flex items-center justify-center w-full h-full relative">
          {hazardsOnTile.map((h, hIdx) => (
            <div
              key={hIdx}
              className="absolute inset-0 flex items-center justify-center"
            >
              <HazardIcon
                type={h.type}
                hazard={h}
                dir={h.dir}
                turnCount={turnCount}
                hasCoin={isCoin}
                isOccupied={isPlayer || !!enemyRobot}
                pos={pos}
              />
            </div>
          ))}
        </div>
      )}
      {isPlayer && magnetPullRobotId !== playerRobot.id && !overlayRobotIds?.includes(playerRobot.id) && (
        <div
          data-testid={`robot-${playerRobot.id}`}
          className="absolute top-1/2 left-1/2 z-10 w-4/5 h-4/5 transition-all duration-300 ease-in-out"
          style={{
            transform: `translate(-50%, -50%) rotate(${
              robotVisualDegrees[playerRobot.id] || playerRobot.facing * 90
            }deg)`,
            filter: [
              playerRobot.shieldActive
                ? "drop-shadow(0 0 6px rgba(103,232,249,0.95)) drop-shadow(0 0 14px rgba(34,211,238,0.7))"
                : "",
              playerRobot.drainedSlots ? "grayscale(1)" : "",
            ].filter(Boolean).join(" ") || undefined,
            opacity: playerRobot.drainedSlots ? 0.65 : undefined,
          }}
          data-shield-glow={playerRobot.shieldActive || undefined}
          data-drained={playerRobot.drainedSlots || undefined}
        >
          <span
            data-testid={`pos-robot-${playerRobot.id}`}
            data-position={`[${playerRobot.position.x},${playerRobot.position.y}]`}
            className="hidden"
          />
          <RobotPiece source={playerRobot} color={getColorHex(playerRobot.color)} symbol={getRobotSymbol(playerRobot)} symbolClassName="text-slate-950 font-black font-orbitron text-xs sm:text-sm md:text-lg lg:text-xl" className="h-full w-full" />
        </div>
      )}
      {enemyRobot && magnetPullRobotId !== enemyRobot.id && !overlayRobotIds?.includes(enemyRobot.id) && (
        <div
          data-testid={`robot-${enemyRobot.id}`}
          className="absolute top-1/2 left-1/2 z-10 w-4/5 h-4/5 transition-all duration-300 ease-in-out"
          style={{
            transform: `translate(-50%, -50%) rotate(${
              robotVisualDegrees[enemyRobot.id] || enemyRobot.facing * 90
            }deg)`,
            filter: [
              enemyRobot.shieldActive
                ? "drop-shadow(0 0 6px rgba(103,232,249,0.95)) drop-shadow(0 0 14px rgba(34,211,238,0.7))"
                : "",
              enemyRobot.drainedSlots ? "grayscale(1)" : "",
            ].filter(Boolean).join(" ") || undefined,
            opacity: enemyRobot.drainedSlots ? 0.65 : undefined,
          }}
          data-shield-glow={enemyRobot.shieldActive || undefined}
          data-drained={enemyRobot.drainedSlots || undefined}
        >
          <span
            data-testid={`pos-robot-${enemyRobot.id}`}
            data-position={`[${enemyRobot.position.x},${enemyRobot.position.y}]`}
            className="hidden"
          />
          <RobotPiece source={enemyRobot} color={getColorHex(enemyRobot.color)} symbol={getRobotSymbol(enemyRobot)} symbolClassName="text-white font-black font-orbitron text-[10px] sm:text-xs md:text-sm lg:text-lg" className="h-full w-full" />
        </div>
      )}

      {((isPlayer && playerRobot.drainedSlots) || enemyRobot?.drainedSlots) ? (
        <div
          data-testid="drained-badge"
          aria-hidden="true"
          className="absolute bottom-[2%] left-[2%] z-20 rounded bg-slate-800 px-1 text-[8px] font-black leading-tight text-slate-200 border border-slate-500"
        >
          -1 slot
        </div>
      ) : null}
      {hasMine && (
        <div data-testid="mine" aria-hidden="true"
          className="absolute bottom-[6%] right-[6%] z-20 h-[26%] w-[26%] rounded-full bg-red-500 border border-red-200 shadow-[0_0_8px_rgba(239,68,68,0.9)] motion-safe:animate-pulse" />
      )}
      {hasBullet && (
        <div data-testid="bullet-tile" aria-hidden="true"
          className="absolute top-1/2 left-1/2 z-20 h-[52%] w-[30%] bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.95)]"
          style={{
            borderRadius: "999px 999px 18% 18% / 60% 60% 12% 12%",
            transform: `translate(-50%, -50%) rotate(${(bulletDirection ?? 0) * 90}deg)`,
          }} />
      )}
      {speechText && (
        <div aria-hidden="true" data-testid="bot-speech-bubble" className="absolute bottom-full left-1/2 z-[60] mb-1 w-40 -translate-x-1/2 pointer-events-none rounded-lg bg-white px-2 py-1 text-center text-[11px] font-bold leading-tight text-slate-900 shadow-lg motion-safe:animate-in motion-safe:fade-in">
          {speechText}
          <div className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-white" />
        </div>
      )}
      {coinEffects.map(
        (effect) =>
          isSamePos(effect.pos, pos) && (
            <div
              key={effect.id}
              className="absolute inset-0 pointer-events-none z-50 flex items-center justify-center animate-out fade-out slide-out-to-top-8 duration-1000 fill-mode-forwards"
            >
              <Coins
                size="80%"
                className="text-yellow-300 drop-shadow-[0_0_10px_rgba(253,224,71,0.8)]"
              />
            </div>
          )
      )}

      {activeTile &&
        isSamePos(activeTile, pos) &&
        (() => {
          const { containerClass, arrowClass } = getTooltipPosition(x, y);
          return (
            <div className={containerClass}>
              {isWall && "WALL: Blocks movement."}
              {hazardsOnTile
                .map((h) =>
                  getTileDescription(pos, false, false, h, turnSequencing, turnCount)
                )
                .join(" | ")}
              {!isWall &&
                hazardsOnTile.length === 0 &&
                isCoin &&
                "COIN: Collect for points."}
              {!isWall &&
                hazardsOnTile.length === 0 &&
                !isCoin &&
                "CLEAR: Safe to move."}
              <div className={arrowClass} />
            </div>
          );
        })()}
    </div>
  );
};
