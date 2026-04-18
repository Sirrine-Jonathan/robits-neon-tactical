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
} from "../../constants.ts";
import { getEnemyMove } from "../../services/geminiService";
import {
  Coins,
  BrickWall,
  User,
  Waypoints,
  MoveRight,
  RefreshCw,
  RefreshCcw,
  Triangle,
  Cpu,
  Zap,
  Droplets,
  Circle,
  Shuffle,
  Magnet,
  ZoomIn,
  ZoomOut,
  Maximize,
  Info,
  Logs,
  X,
  LogOut,
} from "lucide-react";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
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
import FeedbackButton from "./FeedbackButton.tsx";
import PostGameSurveyModal from "./PostGameSurveyModal.tsx";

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

  const getRobotSymbol = (robot: RobotState) => {
    const name = robot.name.toUpperCase();
    if (name === "SIGMA") return "Σ";
    if (name === "OMEGA") return "Ω";
    if (name === "DELTA") return "Δ";
    if (name === "ALPHA") return "α";
    return robot.name.charAt(0).toUpperCase();
  };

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
  React.useEffect(() => {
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

        // Delay slightly to let the "WINS!" screen appear first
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
            // Guest: Show if not done locally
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

  const getHazardIcon = (
    type: Hazard["type"],
    dir?: Direction,
    extra?: any,
    turnCount?: number,
    hasCoin?: boolean,
    isOccupied?: boolean,
    pos?: Position // Add pos parameter
  ) => {
    const size = "60%";
    const stableRandom = pos ? ((pos.x * 7 + pos.y * 13) % 40) / 10 : 0; // Stable 0-4s delay based on coordinates

    switch (type) {
      case "CONVEYOR":
      case "EXPRESS_CONVEYOR":
        const isExpress = type === "EXPRESS_CONVEYOR";
        const iconSize = isExpress ? 10 : 16;
        return (
          <div
            className={`w-full h-full overflow-hidden flex items-center justify-center ${isExpress ? "text-cyan-400" : "text-emerald-400"}`}
            style={{
              transform: `rotate(${dir! * 90}deg)`,
            }}
          >
            <div
              className="flex flex-col items-center gap-[3px] animate-conveyor-scroll"
              style={{
                animationDuration: "16s",
                animationDelay: `-${stableRandom * 4}s`,
                willChange: "transform",
              }}
            >
              {[...Array(30)].map((_, i) => (
                <div key={i} className="flex gap-1 flex-shrink-0">
                  <Triangle
                    size={iconSize}
                    fill="currentColor"
                    strokeWidth={1}
                  />
                  {isExpress && (
                    <Triangle
                      size={iconSize}
                      fill="currentColor"
                      strokeWidth={1}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      case "COIN_SPAWNER":
        const interval = extra?.interval;
        const nextSpawnTurn = extra?.nextSpawnTurn;
        const waitingForClear = extra?.waitingForClear;

        let turnsLeft;
        if (waitingForClear) {
          turnsLeft = interval; // Show full interval or some indicator?
        } else if (nextSpawnTurn !== undefined && turnCount !== undefined) {
          turnsLeft = Math.max(0, nextSpawnTurn - turnCount);
        } else if (interval && turnCount !== undefined) {
          // Fallback for legacy/initial
          const offset = extra?.spawnOffset || 0;
          turnsLeft = 1 + offset;
        }

        return (
          <div className="flex items-center justify-center relative w-full h-full">
            <Circle
              size="75%"
              className={
                waitingForClear ? "text-red-500/50" : "text-yellow-600/50"
              }
            />
            {!hasCoin && interval !== undefined && turnsLeft !== undefined && (
              <span
                className={`absolute text-[10px] md:text-xs font-bold ${
                  waitingForClear ? "text-red-500" : "text-yellow-500"
                }`}
              >
                {waitingForClear ? "wait" : turnsLeft}
              </span>
            )}
          </div>
        );
      case "ROTATOR":
      case "ROTATOR_CW":
        if (type === "ROTATOR" && extra?.clockwise === false)
          return <RefreshCcw size={size} className="text-fuchsia-500" />;
        return <RefreshCw size={size} className="text-fuchsia-500" />;
      case "ROTATOR_CCW":
        return <RefreshCcw size={size} className="text-fuchsia-500" />;
      case "INSTANT_ROTATOR_CW":
        return (
          <RefreshCw
            size={size}
            className={`text-cyan-400 ${isOccupied ? "" : "animate-[spin_6s_linear_infinite]"}`}
          />
        );
      case "INSTANT_ROTATOR_CCW":
        return (
          <RefreshCcw
            size={size}
            className={`text-cyan-400 ${isOccupied ? "" : "animate-[spin_6s_linear_infinite_reverse]"}`}
          />
        );
      case "PUSHER":
        return (
          <MoveRight
            size={size}
            className="text-rose-500"
            style={{ transform: `rotate(${dir! * 90 - 90}deg)` }}
          />
        );
      case "WARP":
        return <Waypoints size={size} className="text-indigo-500" />;
      case "SLICK":
        return <Droplets size={size} className="text-blue-400" />;
      case "SCRAMBLER":
        return <Shuffle size={size} className="text-orange-400" />;
      case "SHOCK":
        return <Zap size={size} className="text-yellow-300" />;
      case "MAGNET":
        return <Magnet size={size} className="text-purple-400" />;
      default:
        return null;
    }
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
              <p className="text-slate-300 text-xs uppercase tracking-[0.3em] mt-1">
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
                      <span className="text-[10px] font-bold text-slate-100 truncate">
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
            <p className="text-[10px] text-slate-400 uppercase font-bold tracking-widest italic">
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
              <span className="text-[10px] font-black text-slate-300 uppercase tracking-widest px-2 border-r border-slate-800 mr-2">
                Archive
              </span>
              <button
                onClick={() => handleViewTurn(-1)}
                className={`px-3 py-1 rounded text-[10px] font-black transition-all ${
                  currentViewTurn === -1
                    ? "bg-emerald-500 text-slate-950 shadow-[0_0_10px_rgba(16,185,129,0.3)]"
                    : "bg-slate-800 text-slate-200 hover:bg-slate-700"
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
                        : "bg-slate-800/50 text-slate-300 hover:bg-slate-800"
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
                      isSkippingRef.current = true;
                      pushToDataLayer({ event: 'playback_skipped', turnNumber: battle?.turnCount });
                    }}
                    disabled={isSkipping}
                    className={`flex items-center gap-2 px-6 py-2 rounded-full font-orbitron font-black text-xs uppercase tracking-[0.2em] transition-all shadow-xl border ${
                      isSkipping 
                      ? "bg-slate-800 text-slate-300 border-slate-700 cursor-not-allowed" 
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
                    <span className="text-[9px] font-black text-slate-300 group-hover:text-slate-100 uppercase tracking-widest transition-colors">Always Skip</span>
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
                            className="text-slate-200 hover:text-white transition-colors"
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
                                  className="text-slate-200 fill-slate-800/50"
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
                                      {getHazardIcon(
                                        h.type,
                                        h.dir,
                                        { ...h }, // Pass full hazard object
                                        battle.turnCount,
                                        isCoin,
                                        isPlayer || !!enemyRobot,
                                        pos // Pass current tile position
                                      )}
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
                                      backgroundColor:
                                        battle.playerRobot.color === "cyan"
                                          ? "#06b6d4"
                                          : battle.playerRobot.color ===
                                              "fuchsia"
                                            ? "#e879f9"
                                            : battle.playerRobot.color ===
                                                "orange"
                                              ? "#fb923c"
                                              : battle.playerRobot.color ===
                                                  "purple"
                                                ? "#a855f7"
                                                : battle.playerRobot.color,
                                      borderRadius: "50% 50% 15% 15%",
                                      clipPath:
                                        "polygon(0% 0%, 100% 0%, 100% 100%, 50% 90%, 0% 100%)",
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
                                      backgroundColor:
                                        enemyRobot.color === "cyan"
                                          ? "#06b6d4"
                                          : enemyRobot.color === "fuchsia"
                                            ? "#e879f9"
                                            : enemyRobot.color === "orange"
                                              ? "#fb923c"
                                              : enemyRobot.color === "purple"
                                                ? "#a855f7"
                                                : enemyRobot.color,
                                      borderRadius: "50% 50% 15% 15%",
                                      clipPath:
                                        "polygon(0% 0%, 100% 0%, 100% 100%, 50% 90%, 0% 100%)",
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
            <h3 className="text-[10px] font-black text-slate-300 uppercase tracking-[0.2em] mb-1">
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
                className="flex items-center gap-3 px-3 py-2 bg-slate-800/50 hover:bg-slate-700 text-slate-200 hover:text-slate-200 rounded text-sm font-bold transition-all border border-slate-700/30 hover:border-slate-600 group w-full"
              >
                <div className="p-1.5 bg-slate-900/50 rounded text-slate-300 group-hover:text-cyan-500/50 transition-colors">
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
              <p className="text-slate-200 text-sm mt-2 font-rajdhani">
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
                className="w-full bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold py-3 rounded border border-slate-700 transition-all uppercase tracking-widest text-xs"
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

