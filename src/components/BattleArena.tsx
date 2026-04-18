import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Team,
  Command,
  RobotState,
  BattleState,
  Position,
  Hazard,
} from "../../types";
import {
  GRID_SIZE,
  getColorHex,
} from "../../constants";
import {
  BrickWall,
  User,
  Waypoints,
  MoveRight,
  Zap,
  ZoomIn,
  ZoomOut,
  Maximize,
  Info,
  Logs,
  X,
  LogOut,
  Cpu,
  Coins,
} from "lucide-react";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
import { useAuth } from "../contexts/AuthContext";
import { API_BASE_URL } from "../../constants";
import ScoreDisplay from "./ScoreDisplay";
import { Log } from "./Log";
import { ProgramCommands } from "./ProgramCommands";
import { FieldStatus } from "./FieldStatus";
import { BattleStatus } from "./BattleStatus";
import { Accordion } from "./common/Accordion.tsx";
import { HazardIntelContent } from "./HazardIntelContent";
import AdOverlay from "./AdOverlay";
import { pushToDataLayer } from "../utils/gtm";
import FeedbackButton from "./FeedbackButton.tsx";
import PostGameSurveyModal from "./PostGameSurveyModal.tsx";
import HazardIcon from "./HazardIcon";
import { useBattleEngine } from "../hooks/useBattleEngine";
import { useGameAnimations, usePlayerLockNotifications } from "../hooks/useGameAnimations";
import { isSamePos, COINS_TO_WIN } from "../../constants";

// --- Battle Arena Component ---
const BattleArena: React.FC<{
  onQuit: () => void;
  battle: BattleState;
  setBattle: (
    val: BattleState | ((prev: BattleState | null) => BattleState | null)
  ) => void;
  isMultiplayer?: boolean;
  gameId?: string;
  executionLog?: any[];
  gameStatus?: string;
  onStartGame?: () => void;
  history?: any[];
  hasLockedMoves?: boolean;
  lockedMoves?: Command[];
  playerLockStatus?: any[];
  gameName?: string | null;
  onReset?: () => void;
  onTerminate?: () => void;
}> = ({
  onQuit,
  battle: serverBattle,
  setBattle: setServerBattle,
  isMultiplayer,
  gameId,
  executionLog,
  gameStatus,
  onStartGame,
  history,
  hasLockedMoves,
  lockedMoves,
  playerLockStatus,
  gameName,
  onReset,
  onTerminate,
}) => {
  const { token, user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [showMobileIntel, setShowMobileIntel] = useState(false);
  const [showQuitConfirm, setShowQuitConfirm] = useState(false);
  const [activeTile, setActiveTile] = useState<Position | null>(null);
  const [showSurvey, setShowSurvey] = useState(false);

  const {
    battle,
    isReplaying,
    setIsReplaying,
    isAlwaysSkip,
    setIsAlwaysSkip,
    isSkipping,
    setIsSkipping,
    activeReplayId,
    currentViewTurn,
    handleViewTurn,
    showAd,
    handleCloseAd,
    replayIndex,
    currentCommandIndex,
    completedPlayerIds,
    lastProgrammedMoves,
    coinEffects,
    executeTurn,
    isPending,
  } = useBattleEngine({
    serverBattle,
    setServerBattle,
    isMultiplayer,
    gameId,
    executionLog,
    history,
    hasLockedMoves,
  });

  const { robotVisualDegrees } = useGameAnimations(battle);
  usePlayerLockNotifications(isMultiplayer, playerLockStatus, serverBattle);

  const [commandQueue, setCommandQueue] = useState<Command[]>([]);
  const addToQueue = (type: any) => {
    if (commandQueue.length < 7) { // PLAYER_MAX_COMMANDS
      setCommandQueue([
        ...commandQueue,
        { id: Math.random().toString(36), type },
      ]);
    }
  };

  const getRobotSymbol = (robot: RobotState) => {
    const name = robot.name.toUpperCase();
    if (name === "SIGMA") return "Σ";
    if (name === "OMEGA") return "Ω";
    if (name === "DELTA") return "Δ";
    if (name === "ALPHA") return "α";
    return robot.name.charAt(0).toUpperCase();
  };

  const winningRobot = battle
    ? [battle.playerRobot, ...battle.enemies].find(
        (r) => r.coins >= COINS_TO_WIN
      )
    : null;
  const isGameOver = !!winningRobot;

  // Track game win event
  useEffect(() => {
    if (isGameOver && winningRobot) {
      const isPlayerWin = winningRobot.team === Team.PLAYER;
      pushToDataLayer({
        event: isMultiplayer ? "multiplayer-game-ended" : "arcade-game-ended",
        result: isPlayerWin ? "win" : "loss",
        winner: winningRobot.name,
        gameId: gameId || "arcade",
        turnCount: battle?.turnCount,
      });

      // Survey Logic
      const checkSurvey = async () => {
        const surveyId = "post_first_game";
        const localDone = localStorage.getItem(`survey_completed_${surveyId}`);
        if (localDone) return;

        setTimeout(async () => {
          if (isAuthenticated) {
            try {
              const res = await fetch(
                `${API_BASE_URL}/check-survey-status?surveyId=${surveyId}`,
                {
                  headers: { Authorization: `Bearer ${token}` },
                }
              );
              if (res.ok) {
                const data = await res.json();
                if (!data.completed) {
                  setShowSurvey(true);
                }
              }
            } catch (e) {
              console.error("Survey check failed", e);
            }
          } else {
            setShowSurvey(true);
          }
        }, 1500);
      };
      checkSurvey();
    }
  }, [
    isGameOver,
    winningRobot,
    isMultiplayer,
    gameId,
    battle?.turnCount,
    isAuthenticated,
    token,
  ]);

  const resetGame = () => {
    if (isMultiplayer) navigate("/lobby");
    else if (onReset) {
      onReset();
      setCommandQueue([]);
    }
  };

  const getTooltipPosition = (x: number, y: number) => {
    const isTop = y < 3;
    const isLeft = x < 3;
    const isRight = x >= GRID_SIZE - 3;
    let containerClass = `absolute z-50 bg-slate-900/95 border border-cyan-500/50 text-cyan-100 text-xs font-bold p-2 rounded shadow-[0_0_10px_rgba(0,0,0,0.8)] w-32 text-center pointer-events-none backdrop-blur-md`;
    containerClass += isTop ? " top-full mt-2" : " bottom-full mb-2";
    if (isLeft) containerClass += " left-0";
    else if (isRight) containerClass += " right-0";
    else containerClass += " left-1/2 -translate-x-1/2";
    let arrowClass = `absolute w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent`;
    arrowClass += isTop
      ? " bottom-full border-b-[6px] border-b-cyan-500/50"
      : " top-full border-t-[6px] border-t-cyan-500/50";
    if (isLeft) arrowClass += " left-4";
    else if (isRight) arrowClass += " right-4";
    else arrowClass += " left-1/2 -translate-x-1/2";
    return { containerClass, arrowClass };
  };

  const getTileDescription = (
    pos: Position,
    isWall: boolean,
    isCoin: boolean,
    hazard?: Hazard
  ) => {
    if (isWall) return "WALL: Blocks movement.";
    if (hazard) {
      switch (hazard.type) {
        case "COIN_SPAWNER":
          return `SPAWNER: Spawns coin every ${hazard.interval} turns.`;
        case "CONVEYOR":
          return "CONVEYOR: Moves 1 tile when occupied.";
        case "EXPRESS_CONVEYOR":
          return "EXPRESS CONVEYOR: Moves 2 tiles when occupied.";
        case "ROTATOR":
        case "ROTATOR_CW":
        case "ROTATOR_CCW":
          return "ROTATOR: Re-orients robot.";
        case "INSTANT_ROTATOR_CW":
        case "INSTANT_ROTATOR_CCW":
          return "INSTANT ROTATOR: Re-orients immediately on contact.";
        case "PUSHER":
          return "PUSHER: Displacement at turn end.";
        case "WARP":
          return "WARP: Teleport.";
        case "SLICK":
          return "OIL SLICK: Slide on contact.";
        case "SCRAMBLER":
          return "SCRAMBLER: Randomizes robot facing.";
        case "SHOCK":
          return "SHOCK: Skips next command.";
        case "MAGNET":
          return "MAGNET: Pulls adjacent robots.";
        default:
          return "HAZARD: Be careful.";
      }
    }
    if (isCoin) return "COIN: Collect for points.";
    return "CLEAR: Safe to move.";
  };

  const handleTileClick = (pos: Position) => {
    if (activeTile && isSamePos(activeTile, pos)) setActiveTile(null);
    else setActiveTile(pos);
  };

  return (
    <div className="h-screen h-[100svh] w-screen bg-[#020617] flex flex-col items-center justify-between p-2 font-rajdhani overflow-hidden relative">
      {isMultiplayer && gameStatus === "waiting" && (
        <div className="absolute inset-0 z-[60] bg-[#020617]/90 backdrop-blur-md flex flex-col items-center justify-center p-4">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 p-8 rounded-xl shadow-2xl space-y-6 text-center">
            <div className="animate-pulse">
              <h2 className="text-2xl font-orbitron font-black text-cyan-400 uppercase tracking-widest">
                Tactical Link Established
              </h2>
              <p className="text-slate-500 text-xs uppercase tracking-[0.3em] mt-1">
                Waiting for Command Initialization
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 py-4">
              {[battle.playerRobot, ...battle.enemies].map(
                (p, i) =>
                  p && (
                    <div
                      key={i}
                      className="flex items-center gap-2 bg-slate-950 p-2 rounded border border-slate-800/50 text-left"
                    >
                      <div
                        className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{ backgroundColor: p.color }}
                      ></div>
                      <span className="text-[10px] font-bold text-slate-300 truncate">
                        {p.name}
                      </span>
                      {p.role === "PLAYER_1" && (
                        <span className="text-[8px] bg-cyan-900/30 text-cyan-400 px-1 rounded border border-cyan-500/30">
                          HOST
                        </span>
                      )}
                    </div>
                  )
              )}
            </div>
            {battle.playerRobot.role === "PLAYER_1" && (
              <button
                onClick={onStartGame}
                className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-3 rounded shadow-[0_0_20px_rgba(6,182,212,0.3)] transition-all transform hover:scale-105"
              >
                START BATTLE
              </button>
            )}
            <p className="text-[10px] text-slate-600 uppercase font-bold tracking-widest italic">
              {battle.playerRobot.role === "PLAYER_1"
                ? "You are the host. Initialize when ready."
                : "Waiting for host to initialize battle sequence..."}
            </p>
          </div>
        </div>
      )}

      <div className="w-full max-w-7xl flex-grow min-h-0 grid grid-cols-1 lg:grid-cols-4 gap-4 items-stretch overflow-hidden">
        <div className="lg:col-span-3 flex flex-col gap-1.5 h-full min-h-0 overflow-hidden">
          {isMultiplayer && history && history.length > 0 && (
            <div className="flex items-center gap-2 bg-slate-900/50 p-2 rounded-lg border border-slate-800/50 overflow-x-auto no-scrollbar flex-shrink-0">
              <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest px-2 border-r border-slate-800 mr-2">
                Archive
              </span>
              <button
                onClick={() => handleViewTurn(-1)}
                className={`px-3 py-1 rounded text-[10px] font-black transition-all ${
                  currentViewTurn === -1
                    ? "bg-emerald-500 text-slate-950 shadow-[0_0_10px_rgba(16,185,129,0.3)]"
                    : "bg-slate-800 text-slate-400 hover:bg-slate-700"
                }`}
              >
                LIVE
              </button>
              <div className="h-4 w-px bg-slate-800 mx-1" />
              {history
                .filter(
                  (h, index, self) =>
                    index ===
                    self.findIndex((t) => t.turnNumber === h.turnNumber)
                )
                .map((h) => (
                  <button
                    key={h.turnNumber}
                    onClick={() => handleViewTurn(h.turnNumber)}
                    className={`px-3 py-1 rounded text-[10px] font-bold transition-all flex-shrink-0 ${
                      currentViewTurn === h.turnNumber
                        ? "bg-cyan-500 text-slate-950"
                        : "bg-slate-800/50 text-slate-500 hover:bg-slate-800"
                    }`}
                  >
                    TURN {h.turnNumber}
                  </button>
                ))}
              {currentViewTurn !== -1 && (
                <div className="ml-auto flex items-center gap-2 pr-2">
                  <span className="text-[10px] font-black text-amber-500 animate-pulse uppercase">
                    Viewing Historical Data
                  </span>
                </div>
              )}
            </div>
          )}
          <ScoreDisplay
            battle={battle}
            playerLockStatus={playerLockStatus}
            activePlayerId={activeReplayId || undefined}
            programmedMoves={lastProgrammedMoves}
            currentCommandIndex={currentCommandIndex}
            completedPlayerIds={completedPlayerIds}
          />
          <div className="bg-slate-900 p-1 rounded-lg border border-slate-800 shadow-2xl relative flex-grow min-h-0 flex flex-col items-center justify-center overflow-hidden">
            <BattleStatus battle={battle} gameName={gameName} />
            
            {/* Replay Controls Overlay */}
            {isReplaying && (
              <div className="absolute top-12 left-1/2 -translate-x-1/2 z-[45] flex flex-col items-center gap-2">
                {!isAlwaysSkip && (
                  <button
                    onClick={() => {
                      setIsSkipping(true);
                      pushToDataLayer({ event: 'playback_skipped', turnNumber: battle?.turnCount });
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
                      <div className={`w-8 h-4 rounded-full transition-colors ${isAlwaysSkip ? 'bg-cyan-500' : 'bg-slate-700'}`} />
                      <div className={`absolute top-0.5 left-0.5 w-3 h-3 bg-white rounded-full transition-transform ${isAlwaysSkip ? 'translate-x-4' : ''}`} />
                    </div>
                    <span className="text-[9px] font-black text-slate-500 group-hover:text-slate-300 uppercase tracking-widest transition-colors">Always Skip</span>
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
                  {showMobileIntel && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm lg:hidden">
                      <div className="bg-slate-900 border border-slate-700 rounded-lg shadow-2xl w-full overflow-hidden">
                        <div className="flex items-center justify-between p-3 border-b border-slate-800 bg-slate-900/50">
                          <h3 className="text-sm font-black text-cyan-400 uppercase tracking-widest flex items-center gap-2">
                            <Cpu size={16} /> Hazard Intel
                          </h3>
                          <button
                            onClick={() => setShowMobileIntel(false)}
                            className="text-slate-400 hover:text-white transition-colors"
                          >
                            <X size={20} />
                          </button>
                        </div>
                        <div className="p-4 max-h-[60vh] overflow-y-auto">
                          <HazardIntelContent />
                        </div>
                      </div>
                    </div>
                  )}
                  <TransformComponent
                    wrapperClass="w-full h-full"
                    wrapperStyle={{ width: "100%", height: "100%" }}
                    contentClass="w-full h-full flex items-center justify-center"
                    contentStyle={{ width: "100%", height: "100%" }}
                  >
                    <div
                      className="grid gap-0.5 max-w-[700px] max-h-full aspect-square"
                      style={{
                        gridTemplateColumns: `repeat(${GRID_SIZE}, minmax(0, 1fr))`,
                      }}
                    >
                      {Array.from({ length: GRID_SIZE * GRID_SIZE }).map(
                        (_, i) => {
                          const x = i % GRID_SIZE;
                          const y = Math.floor(i / GRID_SIZE);
                          const pos = { x, y };
                          const isPlayer = isSamePos(
                            battle.playerRobot.position,
                            pos
                          );
                          const enemyRobot = battle.enemies.find((e) =>
                            isSamePos(e.position, pos)
                          );
                          const isWall = battle.walls.some((w) =>
                            isSamePos(w, pos)
                          );
                          const isCoin = battle.coins.some((c) =>
                            isSamePos(c, pos)
                          );
                          const hazardsOnTile = battle.hazards.filter((h) =>
                            isSamePos(h.pos, pos)
                          );
                          return (
                            <div
                              key={i}
                              onClick={() => handleTileClick(pos)}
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
                                        turnCount={battle.turnCount}
                                        hasCoin={isCoin}
                                        isOccupied={isPlayer || !!enemyRobot}
                                        pos={pos}
                                      />
                                    </div>
                                  ))}
                                </div>
                              )}
                              {isPlayer && (
                                <div
                                  data-testid={`robot-${battle.playerRobot.id}`}
                                  className="absolute top-1/2 left-1/2 z-10 w-4/5 h-4/5 transition-all duration-300 ease-in-out"
                                  style={{
                                    transform: `translate(-50%, -50%) rotate(${
                                      robotVisualDegrees[
                                        battle.playerRobot.id
                                      ] || battle.playerRobot.facing * 90
                                    }deg)`,
                                    filter:
                                      "drop-shadow(0 0 4px rgba(6,182,212,0.9))",
                                  }}
                                >
                                  <span
                                    data-testid={`pos-robot-${battle.playerRobot.id}`}
                                    data-position={`[${battle.playerRobot.position.x},${battle.playerRobot.position.y}]`}
                                    className="hidden"
                                  />
                                  <div
                                    className="w-full h-full flex items-center justify-center"
                                    style={{
                                      backgroundColor: getColorHex(battle.playerRobot.color),
                                      borderRadius: "50% 50% 15% 15%",
                                      clipPath: "polygon(50% 0%, 0% 100%, 100% 100%)",
                                    }}
                                  >
                                    <span
                                      className="text-slate-950 font-black font-orbitron text-xs sm:text-sm md:text-lg lg:text-xl flex items-center justify-center"
                                      style={{
                                        transform: `rotate(-${
                                          robotVisualDegrees[
                                            battle.playerRobot.id
                                          ] || battle.playerRobot.facing * 90
                                        }deg)`,
                                      }}
                                    >
                                      {getRobotSymbol(battle.playerRobot)}
                                    </span>
                                  </div>
                                </div>
                              )}
                              {enemyRobot && (
                                <div
                                  data-testid={`robot-${enemyRobot.id}`}
                                  className="absolute top-1/2 left-1/2 z-10 w-4/5 h-4/5 transition-all duration-300 ease-in-out"
                                  style={{
                                    transform: `translate(-50%, -50%) rotate(${
                                      robotVisualDegrees[enemyRobot.id] ||
                                      enemyRobot.facing * 90
                                    }deg)`,
                                    filter:
                                      "drop-shadow(0 0 3px rgba(0,0,0,0.5))",
                                  }}
                                >
                                  <span
                                    data-testid={`pos-robot-${enemyRobot.id}`}
                                    data-position={`[${enemyRobot.position.x},${enemyRobot.position.y}]`}
                                    className="hidden"
                                  />
                                  <div
                                    className={`w-full h-full flex items-center justify-center`}
                                    style={{
                                      backgroundColor: getColorHex(enemyRobot.color),
                                      borderRadius: "50% 50% 15% 15%",
                                      clipPath: "polygon(50% 0%, 0% 100%, 100% 100%)",
                                    }}
                                  >
                                    <span
                                      className="text-white font-black font-orbitron text-[10px] sm:text-xs md:text-sm lg:text-lg flex items-center justify-center"
                                      style={{
                                        transform: `rotate(-${
                                          robotVisualDegrees[enemyRobot.id] ||
                                          enemyRobot.facing * 90
                                        }deg)`,
                                      }}
                                    >
                                      {getRobotSymbol(enemyRobot)}
                                    </span>
                                  </div>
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
                                  const { containerClass, arrowClass } =
                                    getTooltipPosition(x, y);
                                  return (
                                    <div className={containerClass}>
                                      {isWall && "WALL: Blocks movement."}
                                      {hazardsOnTile
                                        .map((h) =>
                                          getTileDescription(
                                            pos,
                                            false,
                                            false,
                                            h
                                          )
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
                        }
                      )}
                    </div>
                  </TransformComponent>
                </>
              )}
            </TransformWrapper>
            {isGameOver && (
              <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center z-50 rounded-lg backdrop-blur-sm transition:all duration-300">
                <h2 className="text-4xl font-orbitron font-black text-white mb-4 uppercase tracking-widest">
                  {winningRobot.name} WINS!
                </h2>
                <button
                  onClick={async () => {
                    if (isMultiplayer) {
                      const res = await fetch(
                        `${API_BASE_URL}/get-game-state/${gameId}`,
                        { headers: { Authorization: `Bearer ${token}` } }
                      );
                      const gameData = await res.json();
                      if (
                        gameData.gameStatus === "completed" &&
                        gameData.isSingleplayer
                      ) {
                        const isTest =
                          new URLSearchParams(window.location.search).get(
                            "test"
                          ) === "true";
                        await fetch(
                          `${API_BASE_URL}/reset-singleplayer-game${
                            isTest ? "?test=true" : ""
                          }`,
                          {
                            method: "POST",
                            headers: {
                              "Content-Type": "application/json",
                              Authorization: `Bearer ${token}`,
                            },
                          }
                        );
                        navigate(`/arcade${isTest ? "?test=true" : ""}`);
                      } else {
                        navigate("/lobby");
                      }
                    } else {
                      pushToDataLayer({
                        event: "game_rebooted",
                        game_mode: "arcade",
                      });
                      resetGame();
                    }
                  }}
                  className="bg-cyan-500 hover:bg-cyan-400 text-black font-orbitron font-bold py-2 px-8 rounded-sm transition-all uppercase neon-glow-cyan transform hover:scale-105 active:scale-95 text-base"
                >
                  {isMultiplayer ? "CONTINUE" : "REBOOT"}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="hidden lg:flex flex-col gap-2 min-h-0 overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-3 shadow-lg flex-shrink-0">
            <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] mb-1">
              Command & Control
            </h3>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  if (isMultiplayer) onQuit();
                  else setShowQuitConfirm(true);
                }}
                className="flex items-center gap-3 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-sm font-bold transition-all border border-slate-700 hover:border-cyan-500/50 group w-full"
              >
                <div className="p-1.5 bg-slate-900 rounded text-cyan-400 group-hover:text-cyan-300 transition-colors">
                  <LogOut size={14} />
                </div>
                {isMultiplayer ? "EXIT TO LOBBY" : "EXIT TO MENU"}
              </button>
              <a
                href="/about"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  pushToDataLayer({
                    event: "manual_opened",
                    location: "sidebar",
                  })
                }
                className="flex items-center gap-3 px-3 py-2 bg-slate-800/50 hover:bg-slate-700 text-slate-400 hover:text-slate-200 rounded text-sm font-bold transition-all border border-slate-700/30 hover:border-slate-600 group w-full"
              >
                <div className="p-1.5 bg-slate-900/50 rounded text-slate-500 group-hover:text-cyan-500/50 transition-colors">
                  <Info size={14} />
                </div>
                BATTLE MANUAL
              </a>
              <FeedbackButton variant="sidebar" gameId={gameId || "arcade"} />
            </div>
          </div>

          <div className="space-y-2">
            <Accordion
              title="Hazard Intel"
              icon={<Cpu size={14} />}
              defaultOpen={true}
            >
              <HazardIntelContent />
            </Accordion>
            <Accordion
              title="Field Status"
              icon={<User size={14} />}
              defaultOpen={true}
            >
              <FieldStatus battle={battle} />
            </Accordion>
            <Accordion title="Log" icon={<Logs size={14} />} defaultOpen={true}>
              <Log
                battle={battle}
                executionLog={executionLog}
                history={history}
              />
            </Accordion>
          </div>
        </div>
      </div>

      <ProgramCommands
        commandQueue={commandQueue}
        setCommandQueue={setCommandQueue}
        addToQueue={addToQueue}
        executeTurn={() => executeTurn(commandQueue, setCommandQueue)}
        battle={battle}
        isGameOver={isGameOver}
        lockedMoves={lockedMoves}
        isMultiplayer={isMultiplayer}
        isPending={isPending}
      />

      {/* Quit Confirmation Modal */}
      {showQuitConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-slate-900 border border-slate-700 p-8 rounded-xl shadow-2xl max-w-sm w-full text-center space-y-6">
            <div className="w-16 h-16 bg-red-900/20 rounded-full flex items-center justify-center mx-auto border border-red-500/30">
              <LogOut size={32} className="text-red-500" />
            </div>
            <div>
              <h2 className="text-2xl font-orbitron font-black text-white uppercase tracking-widest">
                Terminate Session?
              </h2>
              <p className="text-slate-400 text-sm mt-2 font-rajdhani">
                {isMultiplayer
                  ? "Are you sure you want to leave the match? You can reconnect if the session is still active."
                  : "Are you sure you want to quit? This will PERMANENTLY delete your single-player progress."}
              </p>
            </div>
            <div className="flex flex-col gap-3">
              <button
                onClick={() => {
                  if (onTerminate) onTerminate();
                  else onQuit();
                }}
                className="w-full bg-red-600 hover:bg-red-500 text-white font-orbitron font-black py-3 rounded shadow-[0_0_15px_rgba(220,38,38,0.3)] transition-all"
              >
                {isMultiplayer ? "LEAVE MATCH" : "TERMINATE MISSION"}
              </button>
              <button
                onClick={() => setShowQuitConfirm(false)}
                className="w-full bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold py-3 rounded border border-slate-700 transition-all uppercase tracking-widest text-xs"
              >
                Resume Battle
              </button>
            </div>
          </div>
        </div>
      )}
      {showAd && (
        <AdOverlay onClose={handleCloseAd} isPremium={user?.isPremiumUser} />
      )}
      <PostGameSurveyModal
        isOpen={showSurvey}
        onClose={() => setShowSurvey(false)}
        surveyId="post_first_game"
      />
    </div>
  );
};

export default BattleArena;
