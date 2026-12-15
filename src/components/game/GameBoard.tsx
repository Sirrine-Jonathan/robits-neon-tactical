import React from "react";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
import { ZoomIn, ZoomOut, Maximize, Info, LogOut, Cpu, Zap, LocateFixed } from "lucide-react";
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
  botSpeech?: { robotId: string; name: string; text: string } | null;
}

export const DEFAULT_BOARD_SCALE = 0.9;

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
  botSpeech,
}) => {
  const gridSize = battle.gridSize || GRID_SIZE;
  // Roving tabindex: one tab stop for the whole board, arrow keys
  // move between tiles, Enter/Space selects (same as clicking).
  const [focusedTile, setFocusedTile] = React.useState<Position>(
    battle.playerRobot.position
  );
  const handleGridKeyDown = (e: React.KeyboardEvent) => {
    const moves: Record<string, Position> = {
      ArrowUp: { x: focusedTile.x, y: Math.max(0, focusedTile.y - 1) },
      ArrowDown: { x: focusedTile.x, y: Math.min(gridSize - 1, focusedTile.y + 1) },
      ArrowLeft: { x: Math.max(0, focusedTile.x - 1), y: focusedTile.y },
      ArrowRight: { x: Math.min(gridSize - 1, focusedTile.x + 1), y: focusedTile.y },
    };
    if (moves[e.key]) {
      e.preventDefault();
      const next = moves[e.key];
      setFocusedTile(next);
      document
        .querySelector<HTMLElement>(`[data-testid="tile-${next.x}-${next.y}"]`)
        ?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onTileClick(focusedTile);
    }
  };
  const describeTile = (pos: Position) => {
    const parts = [`Column ${pos.x + 1}, row ${pos.y + 1}`];
    if (isSamePos(battle.playerRobot.position, pos))
      parts.push(
        `your robit ${battle.playerRobot.name}, facing ${["North", "East", "South", "West"][battle.playerRobot.facing]}, ${battle.playerRobot.coins} coins`
      );
    const enemy = battle.enemies.find((en) => isSamePos(en.position, pos));
    if (enemy)
      parts.push(
        `robit ${enemy.name}, facing ${["North", "East", "South", "West"][enemy.facing]}, ${enemy.coins} coins`
      );
    const robotHere = [battle.playerRobot, ...battle.enemies].find((r) => isSamePos(r.position, pos));
    if (robotHere?.shieldActive) parts.push("shield up");
    if (robotHere?.drainedSlots) parts.push(`blast-drained ${robotHere.drainedSlots} slot${robotHere.drainedSlots > 1 ? "s" : ""}`);
    if (battle.walls.some((w) => isSamePos(w, pos))) parts.push("wall");
    if (battle.coins.some((c) => isSamePos(c, pos))) parts.push("coin");
    if ((battle.mines ?? []).some((m) => isSamePos(m.pos, pos))) parts.push("mine");
    if ((battle.bullets ?? []).some((b) => isSamePos(b.pos, pos))) parts.push("bullet");
    for (const h of battle.hazards.filter((hz) => isSamePos(hz.pos, pos)))
      parts.push(`hazard ${h.type.toLowerCase().replaceAll("_", " ")}`);
    if (parts.length === 1) parts.push("empty");
    return parts.join(", ");
  };

  const currentCoinsToWin = battle.coinsToWin || COINS_TO_WIN;
  const winningRobot = [battle.playerRobot, ...battle.enemies].find(
    (r) => r.coins >= currentCoinsToWin
  );
  const isGameOver = !!winningRobot;

  React.useEffect(() => {
    if (battle) {
        console.log(`[BOARD DEBUG] Status: ${battle.gameStatus}, CoinsToWin: ${currentCoinsToWin}, PlayerCoins: ${battle.playerRobot.coins}, EnemyCoins: ${battle.enemies.map(e => `${e.name}:${e.coins}`).join(', ')}`);
    }
  }, [battle, currentCoinsToWin]);

  return (
    <div className="bg-slate-900 p-0 lg:p-1 rounded-none lg:rounded-lg border-y lg:border border-slate-800 shadow-2xl relative flex-grow min-h-0 flex flex-col items-center justify-start overflow-hidden w-full">
      <BattleStatus battle={battle} gameName={gameName} />

      <TransformWrapper
        initialScale={typeof window !== "undefined" && window.innerWidth < 1024 ? 1 : DEFAULT_BOARD_SCALE}
        minScale={0.5}
        maxScale={4}
        wheel={{ step: 0.1 }}
        limitToBounds={false}
      >
        {(utils) => (
          <>
            <TransformComponent
              wrapperClass="w-full flex-1 min-h-0"
              wrapperStyle={{ width: "100%", flex: "1 1 auto", minHeight: 0 }}
              contentClass="w-full h-full flex items-center justify-center"
              contentStyle={{ width: "100%", height: "100%" }}
            >
              <div
                data-testid="game-grid"
                role="grid"
                aria-label={`Game board, ${gridSize} by ${gridSize}. Use arrow keys to move between tiles, Enter to select a tile.`}
                onKeyDown={handleGridKeyDown}
                className="relative grid gap-0.5 w-[min(100%,54svh)] lg:w-full max-w-[700px] max-h-full aspect-square mx-auto"
                style={{
                  gridTemplateColumns: `repeat(${battle.gridSize || GRID_SIZE}, minmax(0, 1fr))`,
                }}
              >
                <SpecialEffectOverlay battle={battle} gridSize={gridSize} />
                {Array.from({ length: gridSize }).map((_, y) => (
                  <div key={y} role="row" className="contents">
                    {Array.from({ length: gridSize }).map((__, x) => {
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
                          key={`${x}-${y}`}
                          pos={pos}
                          isPlayer={isPlayer}
                          playerRobot={battle.playerRobot}
                          enemyRobot={enemyRobot}
                          speechText={botSpeech && enemyRobot && botSpeech.robotId===enemyRobot.id ? botSpeech.text : undefined}
                          isWall={isWall}
                          isCoin={isCoin}
                          hazardsOnTile={hazardsOnTile}
                          turnCount={battle.turnCount}
                          turnSequencing={battle.turnSequencing}
                          robotVisualDegrees={robotVisualDegrees}
                          coinEffects={coinEffects}
                          hasMine={(battle.mines ?? []).some((m) => isSamePos(m.pos, pos))}
                          hasBullet={(battle.bullets ?? []).some((b) => isSamePos(b.pos, pos))}
                          activeTile={activeTile}
                          onTileClick={onTileClick}
                          tabIndex={isSamePos(focusedTile, pos) ? 0 : -1}
                          ariaLabel={describeTile(pos)}
                          onFocus={() => setFocusedTile(pos)}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </TransformComponent>
            <div className="flex flex-row justify-center gap-2 pt-1 pb-1 shrink-0">
              <div className="flex gap-2 bg-slate-900/80 p-1 rounded-md border border-slate-700/50 backdrop-blur-sm">
                <button
                  onClick={() => utils.zoomIn()}
                  aria-label="Zoom in"
                  className="p-2 hover:bg-slate-700 rounded text-cyan-400"
                >
                  <ZoomIn size={16} />
                </button>
                <button
                  onClick={() => utils.zoomOut()}
                  aria-label="Zoom out"
                  className="p-2 hover:bg-slate-700 rounded text-cyan-400"
                >
                  <ZoomOut size={16} />
                </button>
                <button
                  onClick={() => utils.resetTransform()}
                  aria-label="Show whole board"
                  title="Show whole board"
                  className="p-2 hover:bg-slate-700 rounded text-cyan-400"
                >
                  <Maximize size={16} />
                </button>
                <button
                  onClick={() => {
                    // Center my robit, keeping the current zoom
                    // (the Maximize button above shows the whole board).
                    const pos = battle.playerRobot.position;
                    const tile = document.querySelector<HTMLElement>(
                      `[data-testid="tile-${pos.x}-${pos.y}"]`
                    );
                    const currentScale =
                      (utils as any).instance?.transformState?.scale ??
                      (utils as any).state?.scale;
                    if (tile) utils.zoomToElement(tile, currentScale, 300);
                    else utils.centerView(currentScale, 300);
                  }}
                  aria-label="Center on my player"
                  title="Center on my player"
                  className="p-2 hover:bg-slate-700 rounded text-cyan-400"
                >
                  <LocateFixed size={16} />
                </button>
                <button
                  onClick={() => {
                    setShowMobileIntel(true);
                    pushToDataLayer({
                      event: "hazard_intel_viewed",
                      location: "mobile_modal",
                    });
                  }}
                  aria-label="Hazard Intel"
                  title="Hazard Intel"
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
                  className="p-2 hover:bg-red-900/50 rounded text-red-400"
                >
                  <LogOut size={16} />
                </button>
              </div>
            </div>          </>
        )}
      </TransformWrapper>
      {isGameOver && winningRobot && (
        <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center z-50 rounded-lg backdrop-blur-sm p-6 text-center transition:all duration-300">
          <h2 className="text-4xl font-orbitron font-black text-white mb-4 px-4 py-2 uppercase tracking-widest">
            {winningRobot.name} WINS!
          </h2>
          <button
            onClick={() => {
              if (onReset) onReset();
            }}
            className="bg-cyan-500 hover:bg-cyan-400 text-black font-orbitron font-bold py-2 px-8 rounded-sm transition-all uppercase neon-glow-cyan transform hover:scale-105 active:scale-95 text-base"
          >
            {isMultiplayer ? "CONTINUE" : "PLAY AGAIN"}
          </button>
          {!isMultiplayer && (
            <button
              onClick={onQuit}
              className="mt-3 border border-white/60 bg-slate-900/80 hover:bg-slate-800 text-white font-orbitron font-bold py-2 px-8 rounded-sm transition-all uppercase text-sm"
            >
              EXIT TO MENU
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default GameBoard;

/**
 * Playback animation for specials. The bullet is one element that
 * travels continuously from the shooter's tile to the far edge over
 * the snapshot's display time (Web Animations transform), not a
 * tile-by-tile jump. Blast pulses its 3x3 ring; shield is drawn as
 * a ring on the robot tile itself (BoardTile).
 */
function SpecialEffectOverlay({ battle, gridSize }: { battle: BattleState; gridSize: number }) {
  const effect: any = battle.activeEffect;
  const bulletRef = React.useRef<HTMLDivElement>(null);
  const tilePct = 100 / gridSize;
  React.useEffect(() => {
    if (!effect || (effect.kind !== "SHOOT" && effect.kind !== "BULLET") || !bulletRef.current) return;
    const end = effect.to || effect.tiles[effect.tiles.length - 1] || effect.from;
    const dx = (end.x - effect.from.x) * 100;
    const dy = (end.y - effect.from.y) * 100;
    const anim = bulletRef.current.animate(
      [
        { transform: "translate(-50%, -50%) translate(0%, 0%)", opacity: 1 },
        { transform: `translate(-50%, -50%) translate(${dx}%, ${dy}%)`, opacity: 1, offset: 0.85 },
        { transform: `translate(-50%, -50%) translate(${dx}%, ${dy}%)`, opacity: 0 },
      ],
      { duration: 750, easing: "linear", fill: "forwards" }
    );
    return () => anim.cancel();
  }, [effect?.snapshotIndex, effect?.kind]);
  if (!effect) return null;
  if (effect.kind === "SHOOT" || effect.kind === "BULLET") {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
        <div
          ref={bulletRef}
          data-testid="bullet"
          className="absolute rounded-full bg-amber-300 shadow-[0_0_12px_rgba(252,211,77,0.95)]"
          style={{
            width: `${tilePct * 0.45}%`,
            height: `${tilePct * 0.45}%`,
            left: `${(effect.from.x + 0.5) * tilePct}%`,
            top: `${(effect.from.y + 0.5) * tilePct}%`,
            transform: "translate(-50%, -50%)",
          }}
        />
      </div>
    );
  }
  if (effect.kind === "LASER") {
    const end = effect.tiles[effect.tiles.length - 1] || effect.from;
    const horizontal = end.y === effect.from.y;
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
        <div
          data-testid="laser-beam"
          className="absolute bg-fuchsia-400 shadow-[0_0_14px_rgba(232,121,249,0.95)] animate-pulse"
          style={horizontal ? {
            height: `${tilePct * 0.22}%`,
            top: `${(effect.from.y + 0.5) * tilePct}%`,
            left: `${(Math.min(effect.from.x, end.x) + 0.5) * tilePct}%`,
            width: `${Math.abs(end.x - effect.from.x) * tilePct}%`,
            transform: "translateY(-50%)",
          } : {
            width: `${tilePct * 0.22}%`,
            left: `${(effect.from.x + 0.5) * tilePct}%`,
            top: `${(Math.min(effect.from.y, end.y) + 0.5) * tilePct}%`,
            height: `${Math.abs(end.y - effect.from.y) * tilePct}%`,
            transform: "translateX(-50%)",
          }}
        />
      </div>
    );
  }
  if (effect.kind === "BLAST") {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
        <div
          data-testid="blast-ring"
          className="absolute rounded-full border-4 border-orange-400/90 bg-orange-500/20 animate-ping"
          style={{
            width: `${tilePct * 3}%`,
            height: `${tilePct * 3}%`,
            left: `${(effect.from.x - 1) * tilePct}%`,
            top: `${(effect.from.y - 1) * tilePct}%`,
          }}
        />
      </div>
    );
  }
  return null;
}
