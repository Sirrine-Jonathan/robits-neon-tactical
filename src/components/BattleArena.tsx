import React, { useState, startTransition } from "react";
import { useNavigate } from "react-router-dom";
import {
  Team,
  Direction,
  CommandType,
  Command,
  RobotState,
  BattleState,
  Position,
  Hazard,
} from "../types";
import {
  GRID_SIZE,
  DIRECTIONS,
  isSamePos,
  PLAYER_MAX_COMMANDS,
  COINS_TO_WIN,
  MOVE_ANIMATION_DELAY,
  getColorHex,
  API_BASE_URL,
  fillCommandQueue,
} from "../game/utils";
import { getEnemyMove } from "../../services/geminiService";
import {
  User,
  Cpu,
  Zap,
  Logs,
  LogOut,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import ScoreDisplay from "./ScoreDisplay";
import { Log } from "./Log";
import { ProgramCommands } from "./ProgramCommands";
import { FieldStatus } from "./FieldStatus";
import { BattleStatus } from "./BattleStatus";
import { Accordion } from "./common/Accordion.tsx";
import { HazardIntelContent } from "./HazardIntelContent";
import AdOverlay from "./AdOverlay";
import { executeTurn as simExecuteTurn } from "../game/rules";
import { useGamePlayback } from "../hooks/useGamePlayback";
import { pushToDataLayer } from "../utils/gtm";
import GameBoard from "./game/GameBoard";
import PostGameSurveyModal from "./PostGameSurveyModal.tsx";
import FeedbackButton from "./FeedbackButton.tsx";
import Modal from "./common/Modal";

const getContrastingTextColor = (hexcolor: string) => {
  if (hexcolor.startsWith("#")) {
    hexcolor = hexcolor.slice(1);
  }
  if (hexcolor.length === 3) {
    hexcolor = hexcolor
      .split("")
      .map(function (hex) {
        return hex + hex;
      })
      .join("");
  }
  const r = parseInt(hexcolor.substring(0, 2), 16);
  const g = parseInt(hexcolor.substring(2, 4), 16);
  const b = parseInt(hexcolor.substring(4, 6), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 128 ? "#000000" : "#FFFFFF";
};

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
  const { token, logout, user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [showMobileIntel, setShowMobileIntel] = useState(false);
  const [showQuitConfirm, setShowQuitConfirm] = useState(false);
  const [activeTile, setActiveTile] = useState<Position | null>(null);
  const [isAlwaysSkip, setIsAlwaysSkip] = useState(() => {
    return localStorage.getItem("always_skip_playback") === "true";
  });
  const [currentViewTurn, setCurrentViewTurn] = useState<number>(-1);
  const [showAd, setShowAd] = useState(false);
  const lastAdTurnRef = React.useRef<number>(0);
  const [showSurvey, setShowSurvey] = useState(false);
  const [isPending, startTransitionHook] = React.useTransition();

  const [battle, setBattle] = useState<BattleState>(serverBattle);
  const [lastProgrammedMoves, setLastProgrammedMoves] = useState<
    Record<string, Command[]>
  >({});
  const lastProcessedTurnRef = React.useRef<number>(serverBattle?.turnCount || 0);

  const playCoinSound = () => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "sine";
      osc.frequency.setValueAtTime(800, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1200, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } catch (e) { console.error("Audio play failed", e); }
  };

  const [coinEffects, setCoinEffects] = useState<{ id: string; pos: Position }[]>([]);
  const triggerCoinAnimation = (pos: Position) => {
    const id = Math.random().toString(36);
    setCoinEffects((prev) => [...prev, { id, pos }]);
    setTimeout(() => {
      setCoinEffects((prev) => prev.filter((e) => e.id !== id));
    }, 1000);
  };

  const {
    isReplaying,
    isSkipping,
    setIsSkipping,
    isReplayingRef,
    activeReplayId,
    currentCommandIndex,
    completedPlayerIds,
    playTurnExecution,
  } = useGamePlayback({
    currentViewTurn,
    gameId: gameId || "arcade",
    isTest: new URLSearchParams(window.location.search).get("test") === "true",
    onCoinCollect: (pos) => {
      playCoinSound();
      triggerCoinAnimation(pos);
    },
    onHazardEncounter: (type, activeId) => {
      pushToDataLayer({
        event: "hazard_encountered",
        hazard_type: type,
        robot_id: activeId,
        gameId: gameId || "arcade",
        turnNumber: battle?.turnCount,
      });
    },
    onReplayComplete: (finalState) => {
      const adsEnabled = import.meta.env.VITE_ADS_ENABLED === "true";
      const shouldShowAd = adsEnabled && !user?.isPremiumUser && finalState.turnCount - lastAdTurnRef.current >= 3;
      if (shouldShowAd) {
        setShowAd(true);
        lastAdTurnRef.current = finalState.turnCount;
        setPendingFinalState(finalState);
      } else {
        setBattle(finalState);
      }
    },
  });

  const [pendingFinalState, setPendingFinalState] = useState<BattleState | null>(null);

  const handleCloseAd = () => {
    setShowAd(false);
    if (pendingFinalState) {
      setBattle(pendingFinalState);
      setPendingFinalState(null);
    }
  };

  // Shortest rotation logic
  const [robotVisualDegrees, setRobotVisualDegrees] = useState<Record<string, number>>({});
  const updateVisualDegrees = (robotId: string, newFacing: number) => {
    setRobotVisualDegrees((prev) => {
      const currentDeg = prev[robotId] || 0;
      const currentFacing = (((currentDeg % 360) + 360) % 360) / 90;
      let diff = newFacing - currentFacing;
      if (diff > 2) diff -= 4;
      if (diff < -2) diff += 4;
      return { ...prev, [robotId]: currentDeg + diff * 90 };
    });
  };

  React.useEffect(() => {
    if (battle) {
      [battle.playerRobot, ...battle.enemies].forEach((r) => {
        const currentDeg = robotVisualDegrees[r.id] || 0;
        const currentFacing = (((currentDeg % 360) + 360) % 360) / 90;
        if (r.facing !== currentFacing) updateVisualDegrees(r.id, r.facing);
      });
    }
  }, [battle]);

  // Sync local battle with server battle only when not replaying
  React.useEffect(() => {
    if (!isReplaying && serverBattle) {
      setBattle(serverBattle);
    }
  }, [serverBattle, isReplaying]);

  // Sync live multiplayer turns
  React.useEffect(() => {
    if (!isMultiplayer || currentViewTurn !== -1) return;
    const syncLive = async () => {
      const turnFromServer = serverBattle.turnCount;
      if (turnFromServer > lastProcessedTurnRef.current) {
        if (executionLog && executionLog.length > 0) {
          lastProcessedTurnRef.current = turnFromServer;
          const turnData = history?.find((h) => h.turnNumber === turnFromServer - 1);
          if (turnData?.movesData) {
            const progMoves: Record<string, Command[]> = {};
            turnData.movesData.forEach((md: any) => { progMoves[md.playerId] = md.moves; });
            setLastProgrammedMoves(progMoves);
          }
          await playTurnExecution(executionLog, serverBattle, setBattle);
        } else {
          setBattle(serverBattle);
          lastProcessedTurnRef.current = turnFromServer;
        }
      } else if (turnFromServer === lastProcessedTurnRef.current) {
        if (!isReplayingRef.current) {
          const stateToSync = { ...serverBattle };
          if (hasLockedMoves && stateToSync.phase === "PROGRAMMING") {
            stateToSync.phase = "WAITING";
          }
          setBattle(stateToSync);
        }
      } else if (lastProcessedTurnRef.current === 0) {
        setBattle(serverBattle);
        lastProcessedTurnRef.current = turnFromServer;
      }
    };
    syncLive();
  }, [serverBattle?.turnCount, executionLog, currentViewTurn, hasLockedMoves, history]);

  const handleViewTurn = (turnNum: number) => {
    if (isReplaying) return;
    if (turnNum === -1) {
      setCurrentViewTurn(-1);
      setBattle(serverBattle);
      return;
    }
    const turnData = history?.find((h) => h.turnNumber === turnNum);
    if (turnData) {
      setCurrentViewTurn(turnNum);
      if (turnData.movesData) {
        const progMoves: Record<string, Command[]> = {};
        turnData.movesData.forEach((md: any) => { progMoves[md.playerId] = md.moves; });
        setLastProgrammedMoves(progMoves);
      }
      const firstSnapshot = turnData.executionLog[0];
      const baseBattle: BattleState = {
        ...serverBattle,
        turnCount: turnNum,
        playerRobot: { ...serverBattle.playerRobot, ...firstSnapshot.robots.find((r: any) => r.id === serverBattle.playerRobot.id) },
        enemies: serverBattle.enemies.map((e) => ({ ...e, ...firstSnapshot.robots.find((r: any) => r.id === e.id) })),
        coins: firstSnapshot.coins,
      };
      playTurnExecution(turnData.executionLog, {
        ...baseBattle,
        ...(() => {
          const last = turnData.executionLog[turnData.executionLog.length - 1];
          return {
            playerRobot: { ...baseBattle.playerRobot, ...last.robots.find((r: any) => r.id === baseBattle.playerRobot.id) },
            enemies: baseBattle.enemies.map((e) => ({ ...e, ...last.robots.find((r: any) => r.id === e.id) })),
            coins: last.coins,
          };
        })(),
      }, setBattle);
    }
  };

  const [commandQueue, setCommandQueue] = useState<Command[]>([]);
  const [localExecutionHistory, setLocalExecutionHistory] = useState<any[]>([]);
  const previewResult = React.useMemo(
    () =>
      commandQueue.length > 0
        ? simExecuteTurn(
            battle,
            { [battle.playerRobot.id]: commandQueue },
            true
          )
        : null,
    [battle, commandQueue]
  );
  const addToQueue = (type: CommandType) => {
    if (commandQueue.length < PLAYER_MAX_COMMANDS) {
      setCommandQueue([...commandQueue, { id: Math.random().toString(36), type }]);
    }
  };

  const executeTurn = async () => {
    if (battle.phase !== "PROGRAMMING" || battle.turn !== Team.PLAYER) return;
    const completedMoves = fillCommandQueue(commandQueue);
    if (isMultiplayer) {
      startTransitionHook(() => { setBattle((p) => ({ ...p!, phase: "EXECUTION" })); });
      try {
        const response = await fetch(`${API_BASE_URL}/submit-moves`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ gameId: parseInt(gameId!), turnNumber: battle.turnCount, moves: completedMoves }),
        });
        if (response.status === 401) { logout(); navigate("/login"); return; }
        const data = await response.json();
        setCommandQueue([]);
        if (!data.turnExecuted) {
          startTransitionHook(() => { setBattle((p) => ({ ...p!, phase: "WAITING" })); });
        }
      } catch (err: any) {
        startTransitionHook(() => { setBattle((p) => ({ ...p!, phase: "PROGRAMMING" })); });
        alert(err.message);
      }
      return;
    }

    // Arcade Mode
    setBattle((p) => ({ ...p!, isThinking: true }));
    const aiMoves: Record<string, Command[]> = {};
    const progMoves: Record<string, Command[]> = { [battle.playerRobot.id]: completedMoves };
    for (const enemy of battle.enemies) {
      const res = await getEnemyMove(battle, enemy.id);
      const moves = res.commands.map((type) => ({ id: Math.random().toString(36), type }));
      aiMoves[enemy.id] = moves;
      progMoves[enemy.id] = moves;
    }
    setLastProgrammedMoves(progMoves);
    setBattle((p) => ({ ...p!, isThinking: false }));
    const { finalState, snapshots } = simExecuteTurn(battle, progMoves, new URLSearchParams(window.location.search).get("test") === "true", battle.turnSequencing);
    setLocalExecutionHistory((previous) => [
      ...previous,
      {
        turnNumber: battle.turnCount,
        movesData: [battle.playerRobot, ...battle.enemies].map((robot) => ({
          playerId: robot.id,
          name: robot.name,
          moves: progMoves[robot.id] || [],
        })),
        executionLog: snapshots,
      },
    ].slice(-10));
    setCommandQueue([]);
    await playTurnExecution(snapshots, finalState, setBattle);
    setServerBattle(finalState);
  };

  const winningRobot = battle ? [battle.playerRobot, ...battle.enemies].find((r) => r.coins >= (battle.coinsToWin || COINS_TO_WIN)) : null;
  const handleTileClick = (pos: Position) => {
    if (activeTile && isSamePos(activeTile, pos)) setActiveTile(null);
    else setActiveTile(pos);
  };

  if (!battle) {
    return <div className="h-screen flex items-center justify-center bg-[#020617] text-cyan-400 font-orbitron font-black uppercase tracking-widest animate-pulse">Establishing Tactical Link...</div>;
  }

  const handleReset = () => {
    setCommandQueue([]);
    setBattle(serverBattle);
    if (onReset) onReset();
  };

  return (
    <div className="h-screen h-[100svh] w-screen bg-[#020617] flex flex-col items-center justify-between p-2 font-rajdhani overflow-hidden relative">
      <div className="w-full max-w-7xl flex-grow min-h-0 grid grid-cols-1 lg:grid-cols-4 gap-4 items-stretch overflow-hidden">
        <div className="lg:col-span-3 flex flex-col gap-1.5 h-full min-h-0 overflow-hidden relative">
          <ScoreDisplay battle={battle} playerLockStatus={playerLockStatus} activePlayerId={activeReplayId || undefined} programmedMoves={lastProgrammedMoves} currentCommandIndex={currentCommandIndex} completedPlayerIds={completedPlayerIds} />
          
          {/* Mobile Replay Controls */}
          {(isReplaying || isAlwaysSkip) && (
            <div className="lg:hidden flex items-center justify-between bg-slate-900/80 p-2 rounded border border-slate-800 backdrop-blur-sm mx-2">
              <div className="flex items-center gap-2">
                <Zap size={14} className={isSkipping ? "text-slate-500" : "text-cyan-400 animate-pulse"} />
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  {isSkipping ? "Calculating..." : (isReplaying ? "Replay Active" : "Auto-Skip On")}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 cursor-pointer">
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
                    <div className={`w-7 h-3.5 rounded-full transition-colors ${isAlwaysSkip ? "bg-cyan-500" : "bg-slate-700"}`} />
                    <div className={`absolute top-0.5 left-0.5 w-2.5 h-2.5 bg-white rounded-full transition-transform ${isAlwaysSkip ? "translate-x-3" : ""}`} />
                  </div>
                  <span className="text-[9px] font-bold text-slate-500 uppercase">Auto-Skip</span>
                </label>
                {!isAlwaysSkip && (
                  <button
                    onClick={() => {
                      setIsSkipping(true);
                      pushToDataLayer({ event: "playback_skipped", turnNumber: battle?.turnCount });
                    }}
                    disabled={isSkipping}
                    className={`px-3 py-1 rounded text-[9px] font-black uppercase transition-all ${
                        isSkipping ? "bg-slate-800 text-slate-600" : "bg-cyan-500 text-slate-950"
                    }`}
                  >
                    Skip
                  </button>
                )}
              </div>
            </div>
          )}

          <GameBoard
            battle={battle}
            robotVisualDegrees={robotVisualDegrees}
            coinEffects={coinEffects}
            activeTile={activeTile}
            onTileClick={handleTileClick}
            isReplaying={isReplaying}
            isAlwaysSkip={isAlwaysSkip}
            isSkipping={isSkipping}
            setIsAlwaysSkip={setIsAlwaysSkip}
            setIsSkipping={setIsSkipping}
            onQuit={onQuit}
            setShowQuitConfirm={setShowQuitConfirm}
            setShowMobileIntel={setShowMobileIntel}
            gameId={gameId}
            isMultiplayer={isMultiplayer}
            gameName={gameName}
            onReset={handleReset}
          />
        </div>
        <div className="hidden lg:flex flex-col gap-2 h-full min-h-0 overflow-y-auto pr-1">
          {/* Desktop Replay Controls Sidebar Panel */}
          {(isReplaying || isAlwaysSkip) && (
            <div className="bg-slate-900 border border-cyan-500/30 rounded-lg p-3 space-y-3 shadow-[0_0_15px_rgba(6,182,212,0.1)] animate-in fade-in slide-in-from-top-2 duration-300">
               <div className="flex items-center gap-2 mb-1">
                  <Zap size={16} className="text-cyan-400" />
                  <h3 className="text-xs font-black text-white uppercase tracking-tighter">Playback Control</h3>
               </div>
               
               {!isAlwaysSkip && (
                  <button
                    onClick={() => {
                      setIsSkipping(true);
                      pushToDataLayer({ event: "playback_skipped", turnNumber: battle?.turnCount });
                    }}
                    disabled={isSkipping}
                    className={`w-full flex items-center justify-center gap-2 py-2 rounded font-orbitron font-black text-[10px] uppercase tracking-widest transition-all ${
                      isSkipping
                        ? "bg-slate-800 text-slate-600 border border-slate-700"
                        : "bg-cyan-500 text-slate-950 hover:bg-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.3)]"
                    }`}
                  >
                    {isSkipping ? "Processing..." : "Fast Forward"}
                  </button>
               )}

               <div className="bg-slate-950/50 p-2 rounded border border-slate-800/50">
                <label className="flex items-center justify-between cursor-pointer group">
                    <span className="text-[9px] font-black text-slate-400 group-hover:text-slate-200 uppercase tracking-widest transition-colors">
                        Auto-Skip Future Turns
                    </span>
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
                        <div className={`w-8 h-4 rounded-full transition-colors ${isAlwaysSkip ? "bg-cyan-500" : "bg-slate-700"}`} />
                        <div className={`absolute top-0.5 left-0.5 w-3 h-3 bg-white rounded-full transition-transform ${isAlwaysSkip ? "translate-x-4" : ""}`} />
                    </div>
                </label>
               </div>
            </div>
          )}

          <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-3 shadow-lg flex-shrink-0">
             <button onClick={() => setShowQuitConfirm(true)} className="flex items-center gap-3 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-sm font-bold w-full"><LogOut size={14} /> EXIT TO MENU</button>
             <FeedbackButton variant="sidebar" gameId={gameId || "arcade"} />
          </div>
          <Accordion title="Hazard Intel" icon={<Cpu size={14} />} defaultOpen={true}><HazardIntelContent turnSequencing={battle.turnSequencing} /></Accordion>
          <Accordion title="Field Status" icon={<User size={14} />} defaultOpen={true}><FieldStatus battle={battle} /></Accordion>
          <Accordion title="Log" icon={<Logs size={14} />} defaultOpen={true}><Log battle={battle} executionLog={executionLog} history={history?.length ? history : localExecutionHistory} /></Accordion>
        </div>
      </div>
      <ProgramCommands commandQueue={commandQueue} setCommandQueue={setCommandQueue} addToQueue={addToQueue} executeTurn={executeTurn} battle={battle} isGameOver={!!winningRobot} lockedMoves={lockedMoves} isMultiplayer={isMultiplayer} isPending={isPending} previewResult={previewResult} />
      {showQuitConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-slate-900 border border-slate-700 p-8 rounded-xl shadow-2xl max-w-sm w-full text-center space-y-6">
            <h2 className="text-2xl font-orbitron font-black text-white uppercase">Exit Match?</h2>
            <div className="flex flex-col gap-3">
              <button onClick={() => onQuit()} className="w-full bg-cyan-600 hover:bg-cyan-500 text-white font-orbitron font-bold py-3 rounded uppercase tracking-widest shadow-[0_0_15px_rgba(6,182,212,0.2)]">Save & Exit</button>
              <button onClick={() => setShowQuitConfirm(false)} className="w-full bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold py-3 rounded">Resume Battle</button>
            </div>
          </div>
        </div>
      )}
      {showAd && <AdOverlay onClose={handleCloseAd} isPremium={user?.isPremiumUser} />}
      <PostGameSurveyModal isOpen={showSurvey} onClose={() => setShowSurvey(false)} surveyId="post_first_game" />
      <Modal
        isOpen={showMobileIntel}
        onClose={() => setShowMobileIntel(false)}
        title="Hazard Intel"
        className="max-w-lg max-h-[85vh]"
      >
        <div className="p-4 overflow-y-auto max-h-[calc(85vh-4rem)]">
          <HazardIntelContent turnSequencing={battle.turnSequencing} />
        </div>
      </Modal>
    </div>
  );
};

export default BattleArena;
