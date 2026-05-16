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
  const currentCoinsToWin = battle.coinsToWin || COINS_TO_WIN;
  const winningRobot = [battle.playerRobot, ...battle.enemies].find(
    (r) => r.coins >= currentCoinsToWin
  );
  const isGameOver = !!winningRobot;

  return (
    <div className="bg-slate-900 p-1 rounded-lg border border-slate-800 shadow-2xl relative flex-grow min-h-0 flex flex-col items-center justify-center overflow-hidden">
      <BattleStatus battle={battle} gameName={gameName} />

      {/* Replay Controls Overlay */}
      {isReplaying && (
        <div className="absolute top-12 left-1/2 -translate-x-1/2 z-[45] flex flex-col items-center gap-2">
          {!isAlwaysSkip && (
            <button
              onClick={() => {
                setIsSkipping(true);
                pushToDataLayer({
                  event: "playback_skipped",
                  turnNumber: battle?.turnCount,
                });
              }}
              disabled={isSkipping}
              className={`flex items-center gap-2 px-6 py-2 rounded-full font-orbitron font-black text-xs uppercase tracking-[0.2em] transition-all shadow-xl border ${
                isSkipping
                  ? "bg-slate-800 text-slate-500 border-slate-700 cursor-not-allowed"
                  : "bg-cyan-500 text-slate-950 border-cyan-400 hover:bg-cyan-400 hover:scale-105 active:scale-95 animate-pulse"
              }`}
            >
              <Zap size={14} className={isSkipping ? "" : "fill-current"} />
              {isSkipping ? "Calculating..." : "Fast Forward"}
            </button>
          )}

          <div className="flex items-center gap-2 bg-slate-950/80 px-3 py-1 rounded-full border border-slate-800 backdrop-blur-sm">
            <label className="flex items-center gap-2 cursor-pointer group">
              <div className="relative">
                <input
                  type="checkbox"
                  checked={isAlwaysSkip}
                  onChange={(e) => {
                    const val = e.target.checked;
                    setIsAlwaysSkip(val);
                    localStorage.setItem("always_skip_playback", String(val));
                  }}
                  className="sr-only"
                />
                <div
                  className={`w-8 h-4 rounded-full transition-colors ${
                    isAlwaysSkip ? "bg-cyan-500" : "bg-slate-700"
                  }`}
                />
                <div
                  className={`absolute top-0.5 left-0.5 w-3 h-3 bg-white rounded-full transition-transform ${
                    isAlwaysSkip ? "translate-x-4" : ""
                  }`}
                />
              </div>
              <span className="text-[9px] font-black text-slate-500 group-hover:text-slate-300 uppercase tracking-widest transition-colors">
                Always Skip
              </span>
            </label>
          </div>
        </div>
      )}

      <TransformWrapper
        initialScale={1}
        minScale={0.5}
        maxScale={4}
        wheel={{ step: 0.1 }}
        limitToBounds={false}
      >
        {(utils) => (
          <>
            <div className="absolute z-40 pointer-events-none bottom-4 md:top-4 md:right-4 md:left-auto md:-translate-x-0 md:flex-col flex flex-row gap-2">
              <div className="md:flex-col pointer-events-auto flex gap-2 bg-slate-900/80 p-1 rounded-md border border-slate-700/50 backdrop-blur-sm">
                <button
                  onClick={() => utils.zoomIn()}
                  aria-label="Zoom in"
                  className="p-1.5 hover:bg-slate-700 rounded text-cyan-400"
                >
                  <ZoomIn size={16} />
                </button>
                <button
                  onClick={() => utils.zoomOut()}
                  aria-label="Zoom out"
                  className="p-1.5 hover:bg-slate-700 rounded text-cyan-400"
                >
                  <ZoomOut size={16} />
                </button>
                <button
                  onClick={() => utils.resetTransform()}
                  aria-label="Reset"
                  className="p-1.5 hover:bg-slate-700 rounded text-cyan-400"
                >
                  <Maximize size={16} />
                </button>
                <button
                  onClick={() => {
                    setShowMobileIntel(true);
                    pushToDataLayer({
                      event: "hazard_intel_viewed",
                      location: "mobile_modal",
                    });
                  }}
                  aria-label="Intel"
                  className="p-1.5 hover:bg-slate-700 rounded text-cyan-400 lg:hidden"
                >
                  <Info size={16} />
                </button>
                <div className="bg-slate-700/50 w-px self-stretch mx-0.5" />
                <button
                  onClick={() => {
                    if (isMultiplayer) onQuit();
                    else setShowQuitConfirm(true);
                  }}
                  aria-label="Quit"
                  className="p-1.5 hover:bg-red-900/50 rounded text-red-400"
                >
                  <LogOut size={16} />
                </button>
              </div>
            </div>

            <TransformComponent
              wrapperClass="w-full h-full"
              wrapperStyle={{ width: "100%", height: "100%" }}
              contentClass="w-full h-full flex items-center justify-center"
              contentStyle={{ width: "100%", height: "100%" }}
            >
              <div
                className="grid gap-0.5 max-w-[700px] max-h-full aspect-square"
                style={{
                  gridTemplateColumns: `repeat(${battle.gridSize || GRID_SIZE}, minmax(0, 1fr))`,
                }}
              >
                {Array.from({ length: (battle.gridSize || GRID_SIZE) * (battle.gridSize || GRID_SIZE) }).map((_, i) => {
                  const currentSize = battle.gridSize || GRID_SIZE;
                  const x = i % currentSize;
                  const y = Math.floor(i / currentSize);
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
            </TransformComponent>
          </>
        )}
      </TransformWrapper>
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
