import React from "react";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
import { ZoomIn, ZoomOut, Maximize, Info, LogOut, Cpu, Zap } from "lucide-react";
import { BattleState, Position, Team } from "../../types";
import { GRID_SIZE, isSamePos, COINS_TO_WIN } from "../../game/utils";
import { BoardTile } from "./BoardTile";
import { BattleStatus } from "../BattleStatus";
import { pushToDataLayer } from "../../utils/gtm";

interface GameBoardProps {
  battle: BattleState;
  robotVisualDegrees: Record<string, number>;
  coinEffects: { id: string; pos: Position }[];
  activeTile: Position | null;
  onTileClick: (pos: Position) => void;
  isReplaying: boolean;
  isAlwaysSkip: boolean;
  isSkipping: boolean;
  setIsAlwaysSkip: (val: boolean) => void;
  setIsSkipping: (val: boolean) => void;
  onQuit: () => void;
  setShowQuitConfirm: (val: boolean) => void;
  setShowMobileIntel: (val: boolean) => void;
  gameId?: string;
  isMultiplayer?: boolean;
  gameName?: string | null;
  onReset?: () => void;
}

const GameBoard: React.FC<GameBoardProps> = ({
  battle,
  robotVisualDegrees,
  coinEffects,
  activeTile,
  onTileClick,
  isReplaying,
  isAlwaysSkip,
  isSkipping,
  setIsAlwaysSkip,
  setIsSkipping,
  onQuit,
  setShowQuitConfirm,
  setShowMobileIntel,
  gameId,
  isMultiplayer,
  gameName,
  onReset,
}) => {
  const winningRobot = [battle.playerRobot, ...battle.enemies].find(
    (r) => r.coins >= COINS_TO_WIN
  );
  const isGameOver = !!winningRobot;

  return (
    <div className="bg-slate-900 p-1 rounded-lg border border-slate-800 shadow-2xl relative flex-grow min-h-0 flex flex-col items-center justify-center overflow-hidden">
      <BattleStatus battle={battle} gameName={gameName} />

      <div className="w-full h-full flex items-center justify-center overflow-auto">
        <div
            className="grid gap-0.5 max-w-[700px] max-h-full aspect-square"
            style={{
                gridTemplateColumns: `repeat(${GRID_SIZE}, minmax(0, 1fr))`,
            }}
        >
            {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, i) => {
                const x = i % GRID_SIZE;
                const y = Math.floor(i / GRID_SIZE);
                const pos = { x, y };
                const isPlayer = isSamePos(battle.playerRobot.position, pos);
                const enemyRobot = battle.enemies.find((e) =>
                isSamePos(e.position, pos)
                );
                const isWall = battle.walls.some((w) => isSamePos(w, pos));
                const isCoin = battle.coins.some((c) => isSamePos(c, pos));
                const hazardsOnTile = battle.hazards.filter((h) =>
                isSamePos(h.pos, pos)
                );
                return (
                <BoardTile
                    key={i}
                    pos={pos}
                    isPlayer={isPlayer}
                    playerRobot={battle.playerRobot}
                    enemyRobot={enemyRobot}
                    isWall={isWall}
                    isCoin={isCoin}
                    hazardsOnTile={hazardsOnTile}
                    turnCount={battle.turnCount}
                    robotVisualDegrees={robotVisualDegrees}
                    coinEffects={coinEffects}
                    activeTile={activeTile}
                    onTileClick={onTileClick}
                />
                );
            })}
        </div>
      </div>
      
      {isGameOver && winningRobot && (
        <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center z-50 rounded-lg backdrop-blur-sm transition:all duration-300">
          <h2 className="text-4xl font-orbitron font-black text-white mb-4 uppercase tracking-widest">
            {winningRobot.name} WINS!
          </h2>
          <button
            onClick={() => {
              if (onReset) onReset();
            }}
            className="bg-cyan-500 hover:bg-cyan-400 text-black font-orbitron font-bold py-2 px-8 rounded-sm transition-all uppercase neon-glow-cyan transform hover:scale-105 active:scale-95 text-base"
          >
            {isMultiplayer ? "CONTINUE" : "REBOOT"}
          </button>
        </div>
      )}
    </div>
  );
};

export default GameBoard;
