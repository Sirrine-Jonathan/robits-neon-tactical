import React, { useState, useRef, useEffect, useTransition } from "react";
import { useNavigate } from "react-router-dom";
import {
  Team,
  CommandType,
  Command,
  BattleState,
  Position,
} from "../../types";
import {
  COINS_TO_WIN,
  MOVE_ANIMATION_DELAY,
  API_BASE_URL,
  DIRECTIONS,
} from "../../constants";
import { getEnemyMove } from "../../services/geminiService";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import { getColorHex } from "../../constants";
import { processRobotMove, applyEndOfTurnRules, resolveMagnets, updateSpawners } from "../game/rules";
import { pushToDataLayer } from "../utils/gtm";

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

interface UseBattleEngineProps {
  serverBattle: BattleState;
  setServerBattle: (val: BattleState | ((prev: BattleState | null) => BattleState | null)) => void;
  isMultiplayer?: boolean;
  gameId?: string;
  executionLog?: any[];
  history?: any[];
  hasLockedMoves?: boolean;
}

export const useBattleEngine = ({
  serverBattle,
  setServerBattle,
  isMultiplayer,
  gameId,
  executionLog,
  history,
  hasLockedMoves,
}: UseBattleEngineProps) => {
  const { token, logout, user } = useAuth();
  const navigate = useNavigate();
  
  const [battle, setBattle] = useState<BattleState>(serverBattle);
  const [isReplaying, setIsReplaying] = useState(false);
  const [isAlwaysSkip, setIsAlwaysSkip] = useState(() => {
    return localStorage.getItem("always_skip_playback") === "true";
  });
  const [isSkipping, setIsSkipping] = useState(false);
  const isSkippingRef = useRef(false);
  const [activeReplayId, setActiveReplayId] = useState<string | null>(null);
  const [currentViewTurn, setCurrentViewTurn] = useState<number>(-1);
  const [showAd, setShowAd] = useState(false);
  const lastAdTurnRef = useRef<number>(0);
  const [pendingFinalState, setPendingFinalState] = useState<BattleState | null>(null);
  const [isPending, startTransition] = useTransition();

  const [replayIndex, setReplayIndex] = useState<number>(-1);
  const [currentCommandIndex, setCurrentCommandIndex] = useState<number>(-1);
  const [completedPlayerIds, setCompletedPlayerIds] = useState<string[]>([]);
  const [lastProgrammedMoves, setLastProgrammedMoves] = useState<Record<string, Command[]>>({});
  const lastProcessedTurnRef = useRef<number>(battle?.turnCount || 0);
  const isReplayingRef = useRef<boolean>(false);

  const [coinEffects, setCoinEffects] = useState<{ id: string; pos: Position }[]>([]);

  // Sync local battle with server battle only when not replaying
  useEffect(() => {
    if (!isReplaying && serverBattle) {
      setBattle(serverBattle);
    }
  }, [serverBattle, isReplaying]);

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

  const playTurnExecution = async (log: any[], finalState: BattleState) => {
    isReplayingRef.current = true;
    setIsReplaying(true);
    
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

    const adsEnabled = import.meta.env.VITE_ADS_ENABLED === "true";
    const shouldShowAd =
      adsEnabled &&
      !user?.isPremiumUser &&
      finalState.turnCount - lastAdTurnRef.current >= 3;

    if (shouldShowAd) {
      setShowAd(true);
      lastAdTurnRef.current = finalState.turnCount;
      setPendingFinalState(finalState);
    } else {
      setBattle(finalState);
    }
  };

  const handleCloseAd = () => {
    setShowAd(false);
    if (pendingFinalState) {
      setBattle(pendingFinalState);
      setPendingFinalState(null);
    }
  };

  useEffect(() => {
    if (!isMultiplayer || currentViewTurn !== -1 || !serverBattle) return;

    const syncLive = async () => {
      const turnFromServer = serverBattle.turnCount;

      if (turnFromServer > lastProcessedTurnRef.current) {
        if (executionLog && executionLog.length > 0) {
          lastProcessedTurnRef.current = turnFromServer;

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
    isMultiplayer,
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

  const executeTurn = async (commandQueue: Command[], setCommandQueue: (q: Command[]) => void) => {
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
    
    // Single-player simulation logic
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
      for (let m = 0; m < 7; m++) { // 7 is PLAYER_MAX_COMMANDS
        const cmd = robotMoves[m];
        if (!cmd) continue;

        if (robot.skipCommandFlag) {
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

  return {
    battle,
    setBattle,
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
  };
};
