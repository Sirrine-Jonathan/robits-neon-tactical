import React, { useState } from "react";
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
} from "../../types";
import {
  GRID_SIZE,
  DIRECTIONS,
  isSamePos,
  PLAYER_MAX_COMMANDS,
  COINS_TO_WIN,
  MOVE_ANIMATION_DELAY,
  getColorHex,
} from "../../constants";
import { getEnemyMove } from "../../services/geminiService";
import {
  User,
  Cpu,
  Zap,
  Info,
  Logs,
  X,
  LogOut,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { API_BASE_URL } from "../../constants";
import { toast } from "sonner";
import ScoreDisplay from "./ScoreDisplay";
import { Log } from "./Log";
import { ProgramCommands } from "./ProgramCommands";
import { FieldStatus } from "./FieldStatus";
import { BattleStatus } from "./BattleStatus";
import { Accordion } from "./common/Accordion.tsx";
import { HazardIntelContent } from "./HazardIntelContent";
import AdOverlay from "./AdOverlay";
import { processRobotMove, applyEndOfTurnRules, resolveMagnets, updateSpawners } from "../game/rules";
import { pushToDataLayer } from "../utils/gtm";
import { HazardIcon } from "./game/HazardIcon";
import { BoardTile } from "./game/BoardTile";
import { GameBoard } from "./game/GameBoard";
import FeedbackButton from "./FeedbackButton.tsx";
import PostGameSurveyModal from "./PostGameSurveyModal.tsx";
import { getRobotSymbol, getTooltipPosition, getTileDescription } from "../utils/gameUIUtils";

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
  const [showMobileIntel, setShowMobileIntel] = useState(false); // State for mobile modal
  const [showQuitConfirm, setShowQuitConfirm] = useState(false); // State for quit confirmation modal
  const [activeTile, setActiveTile] = useState<Position | null>(null); // State for active tile tooltip
  const [isReplaying, setIsReplaying] = useState(false);
  const [isAlwaysSkip, setIsAlwaysSkip] = useState(() => {
    return localStorage.getItem("always_skip_playback") === "true";
  });
  const [isSkipping, setIsSkipping] = useState(false);
  const isSkippingRef = React.useRef(false);
  const [activeReplayId, setActiveReplayId] = useState<string | null>(null);
  const [currentViewTurn, setCurrentViewTurn] = useState<number>(-1); // -1 means live view
  const [showAd, setShowAd] = useState(false);
  const lastAdTurnRef = React.useRef<number>(0);
  const [showSurvey, setShowSurvey] = useState(false);
  const [isPending, startTransition] = React.useTransition();

  // Toast for lock status
  const prevLockStatusRef = React.useRef<any[]>([]);
  React.useEffect(() => {
    if (
      isMultiplayer &&
      playerLockStatus &&
      playerLockStatus.length > prevLockStatusRef.current.length
    ) {
      const newLocks = playerLockStatus.filter(
        (p) =>
          !prevLockStatusRef.current.some(
            (prev) => prev.playerId === p.playerId
          )
      );
      newLocks.forEach((lock) => {
        if (serverBattle) {
          const player = [
            serverBattle.playerRobot,
            ...serverBattle.enemies,
          ].find((r) => r.id === lock.playerId);
          if (player && player.id !== serverBattle.playerRobot.id) {
            const bgColor = getColorHex(player.color);
            const textColor = getContrastingTextColor(bgColor);
            toast(`${player.name} locked their moves.`, {
              style: {
                backgroundColor: bgColor,
                color: textColor,
                border: "1px solid " + textColor,
              },
            });
          }
        }
      });
    }
    prevLockStatusRef.current = playerLockStatus || [];
  }, [playerLockStatus, serverBattle, isMultiplayer]);

  // Local state to prevent replay jitter
  const [battle, setBattle] = useState<BattleState>(serverBattle);

  // Sync local battle with server battle only when not replaying
  React.useEffect(() => {
    if (!isReplaying && serverBattle) {
      setBattle(serverBattle);
    }
  }, [serverBattle, isReplaying]);

  // Track cumulative degrees for smooth visual rotations
  const [robotVisualDegrees, setRobotVisualDegrees] = useState<
    Record<string, number>
  >({});

  const [coinEffects, setCoinEffects] = useState<
    { id: string; pos: Position }[]
  >([]);

  const playCoinSound = () => {
    try {
      const ctx = new (
        window.AudioContext || (window as any).webkitAudioContext
      )();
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
    } catch (e) {
      console.error("Audio play failed", e);
    }
  };

  const triggerCoinAnimation = (pos: Position) => {
    const id = Math.random().toString(36);
    setCoinEffects((prev) => [...prev, { id, pos }]);
    setTimeout(() => {
      setCoinEffects((prev) => prev.filter((e) => e.id !== id));
    }, 1000);
  };

  // Helper to calculate the shortest rotation to a new facing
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

  // Watch for state changes to trigger visual rotations
  React.useEffect(() => {
    if (battle) {
      [battle.playerRobot, ...battle.enemies].forEach((r) => {
        const currentDeg = robotVisualDegrees[r.id] || 0;
        const currentFacing = (((currentDeg % 360) + 360) % 360) / 90;
        if (r.facing !== currentFacing) {
          updateVisualDegrees(r.id, r.facing);
        }
      });
    }
  }, [battle]);

  const [replayIndex, setReplayIndex] = useState<number>(-1);
  const [currentCommandIndex, setCurrentCommandIndex] = useState<number>(-1);
  const [completedPlayerIds, setCompletedPlayerIds] = useState<string[]>([]);
  const [lastProgrammedMoves, setLastProgrammedMoves] = useState<
    Record<string, Command[]>
  >({});
  const lastProcessedTurnRef = React.useRef<number>(battle?.turnCount || 0);
  const isReplayingRef = React.useRef<boolean>(false);

  const playTurnExecution = async (log: any[], finalState: BattleState) => {
    isReplayingRef.current = true;
    setIsReplaying(true);
    
    // Auto-skip only if viewing LIVE turn (-1). Historical reviews should show playback.
    const alwaysSkipSetting = localStorage.getItem("always_skip_playback") === "true";
    const alwaysSkip = alwaysSkipSetting && currentViewTurn === -1;
    
    setIsSkipping(alwaysSkip);
    isSkippingRef.current = alwaysSkip;
    
    setBattle((prev) => ({ ...prev!, phase: "EXECUTION" }));
    setCompletedPlayerIds([]);

    for (let i = 0; i < log.length; i++) {
      const snapshot = log[i];
      setReplayIndex(i);

      const prevActiveId = i > 0 ? log[i - 1].activePlayerId : null;
      if (prevActiveId && prevActiveId !== snapshot.activePlayerId) {
        setCompletedPlayerIds((prev) => [...new Set([...prev, prevActiveId])]);
      }

      setActiveReplayId(snapshot.activePlayerId || null);
      setCurrentCommandIndex(
        snapshot.commandIndex !== undefined ? snapshot.commandIndex : -1
      );

      if (
        snapshot.commandType === "COIN" ||
        snapshot.reason.includes("Collect") ||
        snapshot.reason.includes("Spawn Collect")
      ) {
        const activeRobot = snapshot.robots.find(
          (r: any) => r.id === snapshot.activePlayerId
        );
        if (activeRobot) {
          playCoinSound();
          triggerCoinAnimation(activeRobot.position);
        }
      }

      if (
        [
          "SHOCK",
          "CONVEYOR",
          "SLICK",
          "WARP",
          "ROTATOR",
          "PUSHER",
          "MAGNET",
          "SCRAMBLER",
        ].includes(snapshot.commandType)
      ) {
        pushToDataLayer({
          event: "hazard_encountered",
          hazard_type: snapshot.commandType,
          robot_id: snapshot.activePlayerId,
          gameId: gameId || "arcade",
          turnNumber: battle?.turnCount,
        });
      }

      setBattle((prev) => {
        if (!prev) return null;
        const updatedPlayerRobot = snapshot.robots.find(
          (r: any) => r.id === prev.playerRobot.id
        );
        const updatedEnemies = prev.enemies.map((e) => {
          const sRobot = snapshot.robots.find((r: any) => r.id === e.id);
          return sRobot ? { ...e, ...sRobot } : e;
        });
        return {
          ...prev,
          playerRobot: updatedPlayerRobot
            ? { ...prev.playerRobot, ...updatedPlayerRobot }
            : prev.playerRobot,
          enemies: updatedEnemies,
          coins: snapshot.coins,
        };
      });

      if (!isSkippingRef.current) {
        const isTest =
          new URLSearchParams(window.location.search).get("test") === "true";
        await new Promise((r) =>
          setTimeout(r, isTest ? 100 : MOVE_ANIMATION_DELAY)
        );
      }
    }

    setIsReplaying(false);
    isReplayingRef.current = false;
    setIsSkipping(false);
    isSkippingRef.current = false;
    setReplayIndex(-1);
    setActiveReplayId(null);
    setCurrentCommandIndex(-1);
    setCompletedPlayerIds([]);

    // Logic to show ad between execution and next programming phase
    const adsEnabled = import.meta.env.VITE_ADS_ENABLED === "true";
    const shouldShowAd =
      adsEnabled &&
      !user?.isPremiumUser &&
      finalState.turnCount - lastAdTurnRef.current >= 3;

    if (shouldShowAd) {
      setShowAd(true);
      lastAdTurnRef.current = finalState.turnCount;
      // We will call setBattle(finalState) inside handleCloseAd
      setPendingFinalState(finalState);
    } else {
      setBattle(finalState);
    }
  };

  const [pendingFinalState, setPendingFinalState] =
    useState<BattleState | null>(null);

  const handleCloseAd = () => {
    setShowAd(false);
    if (pendingFinalState) {
      setBattle(pendingFinalState);
      setPendingFinalState(null);
    }
  };

  if (!battle) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#020617] text-cyan-400 font-orbitron font-black uppercase tracking-widest animate-pulse">
        Establishing Tactical Link...
      </div>
    );
  }

  React.useEffect(() => {
    if (!isMultiplayer || currentViewTurn !== -1) return;

    const syncLive = async () => {
      const turnFromServer = serverBattle.turnCount;

      if (turnFromServer > lastProcessedTurnRef.current) {
        if (executionLog && executionLog.length > 0) {
          lastProcessedTurnRef.current = turnFromServer;

          // Set programmed moves for replay
          const turnData = history?.find(
            (h) => h.turnNumber === turnFromServer - 1
          );
          if (turnData && turnData.movesData) {
            const progMoves: Record<string, Command[]> = {};
            turnData.movesData.forEach((md: any) => {
              progMoves[md.playerId] = md.moves;
            });
            setLastProgrammedMoves(progMoves);
          }

          await playTurnExecution(executionLog, serverBattle);
        } else {
          setBattle(serverBattle);
          lastProcessedTurnRef.current = turnFromServer;
        }
      } else if (turnFromServer === lastProcessedTurnRef.current) {
        if (!isReplayingRef.current) {
          const stateToSync = { ...serverBattle };
          if (hasLockedMoves && stateToSync.phase === "PROGRAMMING") {
            stateToSync.phase = "ENVIRONMENT" as any;
          }
          setBattle(stateToSync);
        }
      } else if (lastProcessedTurnRef.current === 0) {
        setBattle(serverBattle);
        lastProcessedTurnRef.current = turnFromServer;
      }
    };

    syncLive();
  }, [
    serverBattle?.turnCount,
    executionLog,
    currentViewTurn,
    hasLockedMoves,
    history,
  ]);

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

      pushToDataLayer({
        event: "archive_turn_viewed",
        turnNumber: turnNum,
        gameId: gameId || "unknown",
      });

      // Set programmed moves for replay
      if (turnData.movesData) {
        const progMoves: Record<string, Command[]> = {};
        turnData.movesData.forEach((md: any) => {
          progMoves[md.playerId] = md.moves;
        });
        setLastProgrammedMoves(progMoves);
      }

      const firstSnapshot = turnData.executionLog[0];
      const baseBattle: BattleState = {
        ...serverBattle,
        turnCount: turnNum,
        playerRobot: {
          ...serverBattle.playerRobot,
          ...firstSnapshot.robots.find(
            (r: any) => r.id === serverBattle.playerRobot.id
          ),
        },
        enemies: serverBattle.enemies.map((e) => ({
          ...e,
          ...firstSnapshot.robots.find((r: any) => r.id === e.id),
        })),
        coins: firstSnapshot.coins,
      };
      playTurnExecution(turnData.executionLog, {
        ...baseBattle,
        ...(() => {
          const last = turnData.executionLog[turnData.executionLog.length - 1];
          return {
            playerRobot: {
              ...baseBattle.playerRobot,
              ...last.robots.find(
                (r: any) => r.id === baseBattle.playerRobot.id
              ),
            },
            enemies: baseBattle.enemies.map((e) => ({
              ...e,
              ...last.robots.find((r: any) => r.id === e.id),
            })),
            coins: last.coins,
          };
        })(),
      });
    }
  };

  const [commandQueue, setCommandQueue] = useState<Command[]>([]);
  const addToQueue = (type: CommandType) => {
    if (commandQueue.length < PLAYER_MAX_COMMANDS) {
      setCommandQueue([
        ...commandQueue,
        { id: Math.random().toString(36), type },
      ]);
    }
  };

  const isTileOccupiedByAnotherRobot = (
    pos: Position,
    currentRobotId: string,
    playerRobot: RobotState,
    enemies: RobotState[]
  ) => {
    if (
      isSamePos(pos, playerRobot.position) &&
      playerRobot.id !== currentRobotId
    )
      return true;
    for (const enemy of enemies) {
      if (isSamePos(pos, enemy.position) && enemy.id !== currentRobotId)
        return true;
    }
    return false;
  };

  const executeTurn = async () => {
    if (battle.phase !== "PROGRAMMING" || battle.turn !== Team.PLAYER) return;
    if (isMultiplayer) {
      startTransition(() => {
        setBattle((p) => ({ ...p!, phase: "EXECUTION" }));
      });
      try {
        const response = await fetch(`${API_BASE_URL}/submit-moves`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            gameId: parseInt(gameId!),
            turnNumber: battle.turnCount,
            moves: commandQueue,
          }),
        });
        if (response.status === 401) {
          logout();
          navigate("/login");
          return;
        }
        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.message || "Failed to submit moves");
        }

        const data = await response.json();
        setCommandQueue([]);
        pushToDataLayer({
          event: "turn_submitted",
          gameId: gameId || "unknown",
          turnNumber: battle.turnCount,
          game_mode: "multiplayer",
        });
        if (isMultiplayer) {
          const bgColor = getColorHex(battle.playerRobot.color);
          const textColor = getContrastingTextColor(bgColor);
          toast("Moves locked in. Waiting for opponents.", {
            style: {
              backgroundColor: bgColor,
              color: textColor,
              border: "1px solid " + textColor,
            },
          });
        }
        if (!data.turnExecuted) {
          startTransition(() => {
            setBattle((p) => ({ ...p!, phase: "ENVIRONMENT" as any }));
          });
        }
      } catch (err: any) {
        startTransition(() => {
          setBattle((p) => ({ ...p!, phase: "PROGRAMMING" }));
        });
        alert(err.message);
      }
      return;
    }
    const aiSequences: Record<string, CommandType[]> = {};
    const progMoves: Record<string, Command[]> = {
      [battle.playerRobot.id]: commandQueue,
    };
    setLastProgrammedMoves(progMoves);
    pushToDataLayer({
      event: "turn_submitted",
      gameId: gameId || "arcade",
      turnNumber: battle.turnCount,
      game_mode: "arcade",
    });
    startTransition(() => {
      setBattle((p) => ({ ...p!, phase: "EXECUTION" }));
    });

    let pRobot = { ...battle.playerRobot };
    let enemies = [...battle.enemies];
    let currentCoins = [...battle.coins];
    let currentHazards = [...battle.hazards];
    const isTest =
      new URLSearchParams(window.location.search).get("test") === "true";
    setBattle((p) => ({ ...p!, isThinking: true }));

    for (const enemy of enemies) {
      const res = await getEnemyMove(
        {
          ...battle,
          playerRobot: pRobot,
          enemies,
          coins: currentCoins,
          isTest,
        },
        enemy.id
      );
      aiSequences[enemy.id] = res.commands;
      progMoves[enemy.id] = res.commands.map((type) => ({
        id: Math.random().toString(36),
        type,
      }));
      setLastProgrammedMoves({ ...progMoves });
    }
    setBattle((p) => ({ ...p!, isThinking: false }));
    const localSnapshots: any[] = [];
    const pushLocalSnapshot = (
      reason: string,
      activeId?: string,
      type?: string,
      cmdIdx?: number
    ) => {
      localSnapshots.push({
        reason,
        activePlayerId: activeId,
        commandType: type,
        commandIndex: cmdIdx,
        robots: [pRobot, ...enemies].map((r) => ({ ...r })),
        coins: [...currentCoins],
      });
    };

    // Update spawners at START of execution
    updateSpawners(
      {
        hazards: currentHazards,
        robots: [pRobot, ...enemies],
        coins: currentCoins,
        turnCount: battle.turnCount,
      },
      (reason, activeId, type) => pushLocalSnapshot(reason, activeId, type)
    );

    const allRobots = [pRobot, ...enemies];
    for (const robot of allRobots) {
      if (allRobots.some((r) => r.coins >= COINS_TO_WIN)) break;
      const robotMoves =
        robot.team === Team.PLAYER
          ? commandQueue
          : aiSequences[robot.id]?.map((type) => ({
              id: Math.random().toString(36),
              type,
            })) || [];
      for (let m = 0; m < PLAYER_MAX_COMMANDS; m++) {
        const cmd = robotMoves[m];
        if (!cmd) continue;

        if (robot.skipCommandFlag) {
          console.log(`[SIM] Skipping command for ${robot.id}`);
          robot.skipCommandFlag = false;
          pushLocalSnapshot("Skipped", robot.id, "SKIP", m);
          continue;
        }

        if (cmd.type === CommandType.TURN_LEFT) {
          robot.facing = (robot.facing + 3) % 4;
          pushLocalSnapshot("Turned Left", robot.id, cmd.type, m);
        } else if (cmd.type === CommandType.TURN_RIGHT) {
          robot.facing = (robot.facing + 1) % 4;
          pushLocalSnapshot("Turned Right", robot.id, cmd.type, m);
        } else if (cmd.type === CommandType.MOVE_FORWARD) {
          const delta = DIRECTIONS[robot.facing];
          processRobotMove(
            robot,
            { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy },
            {
              walls: battle.walls,
              hazards: currentHazards,
              allRobots,
              coins: currentCoins,
              isTest,
              turnCount: battle.turnCount,
            },
            (reason, activeId, type) =>
              pushLocalSnapshot(reason, activeId, type, m)
          );
        } else if (cmd.type === CommandType.STAY) {
          pushLocalSnapshot("Stayed", robot.id, cmd.type, m);
        }
        if (allRobots.some((r) => r.coins >= COINS_TO_WIN)) break;
      }
      
      // Check magnets after each robot's full sequence
      resolveMagnets(
        {
          walls: battle.walls,
          hazards: currentHazards,
          allRobots,
          coins: currentCoins,
          isTest,
          turnCount: battle.turnCount,
        },
        (reason, activeId, type) => pushLocalSnapshot(reason, activeId, type)
      );
    }
    if (!allRobots.some((r) => r.coins >= COINS_TO_WIN)) {
      applyEndOfTurnRules(
        allRobots,
        {
          walls: battle.walls,
          hazards: currentHazards,
          turnCount: battle.turnCount,
          coins: currentCoins,
          isTest,
        },
        pushLocalSnapshot
      );
    }
    const finalState: BattleState = {
      ...battle,
      playerRobot: pRobot,
      enemies: enemies,
      coins: currentCoins,
      phase: "PROGRAMMING",
      turn: Team.PLAYER,
      turnCount: battle.turnCount + 1,
    };
    setCommandQueue([]);
    await playTurnExecution(localSnapshots, finalState);
    setServerBattle(finalState);
  };

  const winningRobot = battle
    ? [battle.playerRobot, ...battle.enemies].find(
        (r) => r.coins >= COINS_TO_WIN
      )
    : null;
  const isGameOver = !!winningRobot;

  // Track game win event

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
            onReset={resetGame}
          />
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
        executeTurn={executeTurn}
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
