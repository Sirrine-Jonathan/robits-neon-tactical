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
  BOT_MAX_COMMANDS,
  COINS_TO_WIN,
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
import ScoreDisplay from "./ScoreDisplay";
import { Log } from "./Log";
import { ProgramCommands } from "./ProgramCommands";
import { FieldStatus } from "./FieldStatus";
import { BattleStatus } from "./BattleStatus";
import { Accordion } from "./Accordion";
import { HazardIntelContent } from "./HazardIntelContent";
import { generateBoardElements } from "../game/boardGenerator";

// --- Battle Arena Component ---
const BattleArena: React.FC<{
  onQuit: () => void;
  initialBattleState?: BattleState;
  isMultiplayer?: boolean;
  gameId?: string;
  executionLog?: any[];
  gameStatus?: string;
  onStartGame?: () => void;
  history?: any[];
  hasLockedMoves?: boolean;
  playerLockStatus?: any[];
}> = ({ 
  onQuit, 
  initialBattleState, 
  isMultiplayer, 
  gameId, 
  executionLog, 
  gameStatus, 
  onStartGame,
  history,
  hasLockedMoves,
  playerLockStatus
}) => {
  const { token, logout, user } = useAuth();
  const navigate = useNavigate();
  const [showMobileIntel, setShowMobileIntel] = useState(false); // State for mobile modal
  const [activeTile, setActiveTile] = useState<Position | null>(null); // State for active tile tooltip
  const [isReplaying, setIsReplaying] = useState(false);
  const [activeReplayId, setActiveReplayId] = useState<string | null>(null);
  const [currentViewTurn, setCurrentViewTurn] = useState<number>(-1); // -1 means live view

  const initBattle = (): BattleState => {
    const { walls, coins, hazards } = generateBoardElements();
    return {
      gridSize: GRID_SIZE,
      turn: Team.PLAYER,
      phase: "PROGRAMMING",
      isThinking: false,
      walls,
      coins,
      hazards,
      turnCount: 0,
      playerRobot: {
        id: "player",
        team: Team.PLAYER,
        name: "ALPHA",
        position: { x: 0, y: 0 },
        facing: Direction.SOUTH,
        coins: 0,
        currentHp: 100,
        maxHp: 100,
        color: "cyan",
        skipCommandFlag: false,
      },
      enemies: [
        {
          id: "bot-1",
          team: Team.ENEMY,
          name: "SIGMA",
          position: { x: GRID_SIZE - 1, y: 0 },
          facing: Direction.SOUTH,
          coins: 0,
          currentHp: 100,
          maxHp: 100,
          color: "fuchsia",
          skipCommandFlag: false,
        },
        {
          id: "bot-2",
          team: Team.ENEMY,
          name: "OMEGA",
          position: { x: 0, y: GRID_SIZE - 1 },
          facing: Direction.NORTH,
          coins: 0,
          currentHp: 100,
          maxHp: 100,
          color: "orange",
          skipCommandFlag: false,
        },
        {
          id: "bot-3",
          team: Team.ENEMY,
          name: "DELTA",
          position: { x: GRID_SIZE - 1, y: GRID_SIZE - 1 },
          facing: Direction.NORTH,
          coins: 0,
          currentHp: 100,
          maxHp: 100,
          color: "purple",
          skipCommandFlag: false,
        },
      ],
    };
  };

  const [battle, setBattle] = useState<BattleState>(
    initialBattleState || initBattle()
  );
  
  const [replayIndex, setReplayIndex] = useState<number>(-1);
  
  // Use Refs for synchronization logic to avoid stale closures during async playback
  const lastProcessedTurnRef = React.useRef<number>(initialBattleState?.turnCount || 0);
  const isReplayingRef = React.useRef<boolean>(false);

  const playTurnExecution = async (log: any[], finalState: BattleState) => {
    isReplayingRef.current = true;
    setIsReplaying(true);
    setBattle(prev => ({ ...prev, phase: "EXECUTION" }));

    for (let i = 0; i < log.length; i++) {
        const snapshot = log[i];
        setReplayIndex(i);
        setActiveReplayId(snapshot.activePlayerId || null);
        
        setBattle(prev => {
            const updatedPlayerRobot = snapshot.robots.find((r: any) => r.id === prev.playerRobot.id);
            const updatedEnemies = prev.enemies.map(e => {
                const sRobot = snapshot.robots.find((r: any) => r.id === e.id);
                return sRobot ? { ...e, ...sRobot } : e;
            });

            return {
                ...prev,
                playerRobot: updatedPlayerRobot ? { ...prev.playerRobot, ...updatedPlayerRobot } : prev.playerRobot,
                enemies: updatedEnemies,
                coins: snapshot.coins
            };
        });
        
        const isMajorStep = snapshot.reason.startsWith("Executed") || snapshot.reason.startsWith("Environment");
        await new Promise(r => setTimeout(r, isMajorStep ? 500 : 250));
    }
    
    setIsReplaying(false);
    isReplayingRef.current = false;
    setReplayIndex(-1);
    setActiveReplayId(null);
    setBattle(finalState);
  };

  // Live Sync Effect
  React.useEffect(() => {
    if (!isMultiplayer || !initialBattleState || currentViewTurn !== -1) return;

    const syncLive = async () => {
        const turnFromServer = initialBattleState.turnCount;
        
        // CASE 1: Server turn is AHEAD of our last processed turn - Trigger Replay
        if (turnFromServer > lastProcessedTurnRef.current) {
            if (executionLog && executionLog.length > 0) {
                console.log(`[SYNC] New turn detected: ${turnFromServer}. Replaying...`);
                lastProcessedTurnRef.current = turnFromServer; 
                await playTurnExecution(executionLog, initialBattleState);
            } else {
                console.log(`[SYNC] New turn ${turnFromServer} detected but no log available. Jumping.`);
                setBattle(initialBattleState);
                lastProcessedTurnRef.current = turnFromServer;
            }
        } 
        // CASE 2: Server turn is the same as our last processed turn
        else if (turnFromServer === lastProcessedTurnRef.current) {
            // Only update if NOT currently replaying to avoid jumping
            if (!isReplayingRef.current) {
                // If server says we have locked moves, force the visual phase to locked
                const stateToSync = { ...initialBattleState };
                if (hasLockedMoves && stateToSync.phase === "PROGRAMMING") {
                    stateToSync.phase = "ENVIRONMENT" as any;
                }
                setBattle(stateToSync);
            }
        }
        // CASE 3: We are somehow AHEAD of the server (shouldn't happen) or first load
        else if (lastProcessedTurnRef.current === 0) {
            setBattle(initialBattleState);
            lastProcessedTurnRef.current = turnFromServer;
        }
    };

    syncLive();
  }, [initialBattleState?.turnCount, executionLog, currentViewTurn]);

  // History Navigation Effect
  const handleViewTurn = (turnNum: number) => {
    if (isReplaying) return;
    
    if (turnNum === -1) {
        // Return to live
        setCurrentViewTurn(-1);
        if (initialBattleState) setBattle(initialBattleState);
        return;
    }

    const turnData = history?.find(h => h.turnNumber === turnNum);
    if (turnData) {
        setCurrentViewTurn(turnNum);
        // We need a base state for the turn start. 
        // For simplicity, we use the initial state of THAT turn (which is the first snapshot)
        const firstSnapshot = turnData.executionLog[0];
        const baseBattle: BattleState = {
            ...battle,
            turnCount: turnNum,
            playerRobot: { ...battle.playerRobot, ...firstSnapshot.robots.find((r: any) => r.id === battle.playerRobot.id) },
            enemies: battle.enemies.map(e => ({ ...e, ...firstSnapshot.robots.find((r: any) => r.id === e.id) })),
            coins: firstSnapshot.coins
        };
        
        // Replay it
        playTurnExecution(turnData.executionLog, {
            ...baseBattle,
            // Final state of turn is the last snapshot
            ...(() => {
                const last = turnData.executionLog[turnData.executionLog.length - 1];
                return {
                    playerRobot: { ...baseBattle.playerRobot, ...last.robots.find((r: any) => r.id === baseBattle.playerRobot.id) },
                    enemies: baseBattle.enemies.map(e => ({ ...e, ...last.robots.find((r: any) => r.id === e.id) })),
                    coins: last.coins
                };
            })()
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
    ) {
      return true;
    }
    for (const enemy of enemies) {
      if (isSamePos(pos, enemy.position) && enemy.id !== currentRobotId) {
        return true;
      }
    }
    return false;
  };

  const handleRobotMove = (
    robot: RobotState,
    targetPos: Position,
    coinsOnBoard: Position[],
    hazards: Hazard[],
    allRobots: RobotState[] // Added allRobots parameter
  ) => {
    let currentPos = robot.position;
    let nextPos = targetPos;

    // Check Initial Wall/Bounds and other robots
    const isWall = battle.walls.some((w) => isSamePos(w, nextPos));
    const isOccupied = isTileOccupiedByAnotherRobot(
      nextPos,
      robot.id,
      allRobots[0], // Player robot is always first
      allRobots.slice(1) // Enemies are the rest
    );
    const inBounds =
      nextPos.x >= 0 &&
      nextPos.x < GRID_SIZE &&
      nextPos.y >= 0 &&
      nextPos.y < GRID_SIZE;

    if (!inBounds || isWall || isOccupied) {
      return { pos: currentPos, collected: 0, coinsOnBoard };
    }

    // Move is valid, update position
    currentPos = nextPos;

    // HAZARD INSTANT EFFECTS (Conveyor & Oil Slick)
    let loopCount = 0;
    while (loopCount < GRID_SIZE * 2) {
      // Safety break
      const hazard = hazards.find((h) => isSamePos(h.pos, currentPos));
      let slideDir: Direction | undefined;

      if (hazard?.type === "CONVEYOR" || hazard?.type === "EXPRESS_CONVEYOR") {
        const isExpress = hazard.type === "EXPRESS_CONVEYOR";
        const maxMoves = isExpress ? 2 : 1;
        
        for (let moveCount = 0; moveCount < maxMoves; moveCount++) {
            const delta = DIRECTIONS[hazard.dir!];
            const slidePos = {
              x: currentPos.x + delta.dx,
              y: currentPos.y + delta.dy,
            };

            // Check if slide is valid (not wall, in bounds or occupied)
            const slideIsWall = battle.walls.some((w) => isSamePos(w, slidePos));
            const slideIsOccupied = isTileOccupiedByAnotherRobot(
              slidePos,
              robot.id,
              allRobots[0],
              allRobots.slice(1)
            );
            const slideInBounds =
              slidePos.x >= 0 &&
              slidePos.x < GRID_SIZE &&
              slidePos.y >= 0 &&
              slidePos.y < GRID_SIZE;

            if (slideInBounds && !slideIsWall && !slideIsOccupied) {
              currentPos = slidePos;
              // Continue loop if express to check for second move
            } else {
              // Hit a wall, occupied tile, or edge, stop here
              break;
            }
        }
      } else if (hazard?.type === "SLICK") {
        // Handle WARP as an instant hazard here
        // Find all other unoccupied warp tiles
        const availableWarps = hazards.filter(
          (h) =>
            h.type === "WARP" &&
            !isSamePos(h.pos, currentPos) && // Cannot warp to self
            !allRobots.some((r) => isSamePos(r.position, h.pos)) // Cannot warp to occupied
        );

        if (availableWarps.length > 0) {
          const randomWarp =
            availableWarps[Math.floor(Math.random() * availableWarps.length)];
          currentPos = { ...randomWarp.pos };
          // After warping, the robot should not immediately re-warp from the new tile in the same instant cycle
          // The while loop will naturally re-check currentPos, but we need to ensure the warp effect is 'consumed'
          // by moving it to the new position and re-evaluating for other instant hazards there.
          // Reset loopCount to prevent infinite loops if warps chain too much, or if a chain of hazards leads back.
          loopCount = 0;
        } else {
          // No available warp destinations, or only self is available.
          break;
        }
      }

      if (slideDir !== undefined) {
        const delta = DIRECTIONS[slideDir];
        const slidePos = {
          x: currentPos.x + delta.dx,
          y: currentPos.y + delta.dy,
        };

        // Check if slide is valid (not wall, in bounds or occupied)
        const slideIsWall = battle.walls.some((w) => isSamePos(w, slidePos));
        const slideIsOccupied = isTileOccupiedByAnotherRobot(
          slidePos,
          robot.id,
          allRobots[0],
          allRobots.slice(1)
        );
        const slideInBounds =
          slidePos.x >= 0 &&
          slidePos.x < GRID_SIZE &&
          slidePos.y >= 0 &&
          slidePos.y < GRID_SIZE;

        if (slideInBounds && !slideIsWall && !slideIsOccupied) {
          currentPos = slidePos;
          // Continue loop to check if we landed on another instant hazard
        } else {
          // Hit a wall, occupied tile, or edge, stop here
          break;
        }
      } else {
        // Not on an instant hazard, stop sliding
        break;
      }
      loopCount++;
    }

    // Coin Collection at FINAL position
    const coinIdx = coinsOnBoard.findIndex((c) => isSamePos(c, currentPos));
    let collected = 0;
    if (coinIdx !== -1) {
      collected = 1;
      coinsOnBoard.splice(coinIdx, 1);
    }

    // SHOCK HAZARD INSTANT EFFECT
    const shockHazard = hazards.find(
      (h) => isSamePos(h.pos, currentPos) && h.type === "SHOCK"
    );
    if (shockHazard) {
      robot.skipCommandFlag = true;
    }

    return { pos: currentPos, collected, coinsOnBoard };
  };

  const applyHazardsToRobot = (
    robot: RobotState,
    currentCoins: Position[],
    hazards: Hazard[],
    allRobots: RobotState[] // Added allRobots parameter
  ): { robot: RobotState; coins: Position[] } => {
    const hazard = hazards.find((h) => isSamePos(h.pos, robot.position));
    if (!hazard) return { robot, coins: currentCoins };

    let nextPos = { ...robot.position };
    let nextFacing = robot.facing;

    // Hazard Execution Order for End-of-Turn Hazards (WARP, CONVEYOR, SLICK are instant)
    // 1. PUSHER
    // 2. ROTATOR_CW
    // 3. ROTATOR_CCW
    // 4. SCRAMBLER
    // 5. MAGNET

    switch (hazard.type) {
      case "ROTATOR":
        if (hazard.clockwise) {
            nextFacing = (robot.facing + 1) % 4;
        } else {
            nextFacing = (robot.facing + 3) % 4;
        }
        break;
      case "ROTATOR_CW":
        nextFacing = (robot.facing + 1) % 4; // 90 degrees clockwise
        break;
      case "ROTATOR_CCW":
        nextFacing = (robot.facing + 3) % 4; // 90 degrees counter-clockwise
        break;
      case "PUSHER":
        if (hazard.dir !== undefined) {
          const delta = DIRECTIONS[hazard.dir];
          nextPos = {
            x: robot.position.x + delta.dx,
            y: robot.position.y + delta.dy,
          };
        }
        break;
      case "SCRAMBLER":
        nextFacing = Math.floor(Math.random() * 4) as Direction; // Full random facing
        break;
      case "MAGNET":
        // Pull adjacent players to the magnet's position
        const magnetPos = hazard.pos;
        const dx = magnetPos.x - robot.position.x;
        const dy = magnetPos.y - robot.position.y;

        // Check if robot is adjacent to the magnet
        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && (dx !== 0 || dy !== 0)) {
          nextPos = { x: magnetPos.x, y: magnetPos.y };
        }
        break;
      case "SLICK": // SLICK is primarily an instant hazard, but can also apply if robot ends turn on it.
        const slickDelta = DIRECTIONS[robot.facing];
        nextPos = {
          x: robot.position.x + slickDelta.dx,
          y: robot.position.y + slickDelta.dy,
        };
        break;
    }

    const result = handleRobotMove(
      robot,
      nextPos,
      currentCoins,
      hazards,
      allRobots
    );
    return {
      robot: {
        ...robot,
        position: result.pos,
        facing: nextFacing,
        coins: robot.coins + result.collected,
      },
      coins: result.coinsOnBoard,
    };
  };

  const applyHazardOfTypeToRobots = (
    robots: RobotState[],
    currentCoins: Position[],
    allHazards: Hazard[],
    hazardTypesToApply: Hazard["type"][]
  ): { robots: RobotState[]; coins: Position[] } => {
    let currentRobotStates = robots.map((r) => ({ ...r }));
    // Safely initialize currentCoinsState to an empty array if currentCoins is not an array
    let currentCoinsState = Array.isArray(currentCoins)
      ? [...currentCoins]
      : [];

    // --- Phase 1: Global MAGNET Pulls ---
    if (hazardTypesToApply.includes("MAGNET")) {
      const magnetHazards = allHazards.filter((h) => h.type === "MAGNET");
      const pulls: { robotId: string; targetPos: Position }[] = [];

      magnetHazards.forEach((magnetHazard) => {
        const magnetPos = magnetHazard.pos;
        robots.forEach((robot) => {
          const dx = magnetPos.x - robot.position.x;
          const dy = magnetPos.y - robot.position.y;
          if (
            Math.abs(dx) <= 1 &&
            Math.abs(dy) <= 1 &&
            (dx !== 0 || dy !== 0) &&
            !isSamePos(robot.position, magnetPos)
          ) {
            pulls.push({ robotId: robot.id, targetPos: magnetPos });
          }
        });
      });

      pulls.forEach(({ robotId, targetPos }) => {
        const robotToUpdate = currentRobotStates.find((r) => r.id === robotId);
        if (robotToUpdate) {
          robotToUpdate.position = targetPos;
        }
      });
    }

    // --- Phase 2: Other Hazards Processing ---
    hazardTypesToApply.forEach((type) => {
      if (type === "MAGNET") return;

      const relevantHazards = allHazards.filter((h) => h.type === type);

      currentRobotStates.forEach((robot, index) => {
        const hazardsOnThisRobot = relevantHazards.filter((h) =>
          isSamePos(h.pos, robot.position)
        );

        if (hazardsOnThisRobot.length > 0) {
          hazardsOnThisRobot.forEach((hazardOnRobot) => {
            const robotToProcess = currentRobotStates[index];
            const result = applyHazardsToRobot(
              robotToProcess,
              currentCoinsState, // This is now safely an array
              [hazardOnRobot],
              currentRobotStates
            );
            currentRobotStates[index] = result.robot;
            currentCoinsState = result.coins; // This assignment should now be safe if result.coinsOnBoard is an array
          });
        }
      });
    });

    return { robots: currentRobotStates, coins: currentCoinsState };
  };

  const checkGameOver = (currentBattleState: BattleState) => {
    const winner = [
      currentBattleState.playerRobot,
      ...currentBattleState.enemies,
    ].find((r) => r.coins >= COINS_TO_WIN);
    if (winner) {
      setBattle((prev) => ({ ...prev, phase: "GAMEOVER" }));
      return true;
    }
    return false;
  };

  const executeTurn = async () => {
    if (battle.phase !== "PROGRAMMING" || battle.turn !== Team.PLAYER) return;

    if (isMultiplayer) {
      setBattle((p) => ({ ...p, phase: "EXECUTION" }));
      try {
        const response = await fetch(`${API_BASE_URL}/submit-moves`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            gameId: parseInt(gameId!),
            turnNumber: battle.turnCount,
            moves: commandQueue
          })
        });

        if (response.status === 401) {
          logout();
          navigate('/login');
          return;
        }

        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.message || "Failed to submit moves");
        }

        const data = await response.json();
        setCommandQueue([]); // Clear moves from UI on success
        
        if (data.turnExecuted) {
           // State will be updated by GameRoom polling
        } else {
           // Still waiting for others
           setBattle(p => ({ ...p, phase: "ENVIRONMENT" as any })); // Using a pseudo-phase for "Locked In"
        }
      } catch (err: any) {
        console.error("Multiplayer execution error:", err);
        setBattle((p) => ({ ...p, phase: "PROGRAMMING" }));
        alert(err.message);
      }
      return;
    }

    setBattle((p) => ({ ...p, phase: "EXECUTION" }));

    let pRobot = { ...battle.playerRobot };
    let enemies = [...battle.enemies];
    // Safely initialize currentCoins to an empty array if battle.coins is not an array
    let currentCoins = Array.isArray(battle.coins) ? [...battle.coins] : [];
    let currentHazards = [...battle.hazards];

    setBattle((p) => ({ ...p, isThinking: true }));
    const aiSequences: Record<string, CommandType[]> = {};
    for (const enemy of enemies) {
      // Pass current state to getEnemyMove
      const res = await getEnemyMove(
        { ...battle, playerRobot: pRobot, enemies, coins: currentCoins },
        enemy.id
      );
      aiSequences[enemy.id] = res.commands;
    }
    setBattle((p) => ({ ...p, isThinking: false }));

    for (let m = 0; m < PLAYER_MAX_COMMANDS; m++) {
      // Player Robot Command
      const pCmd = commandQueue[m];
      if (pCmd) {
        if (pRobot.skipCommandFlag) {
          pRobot.skipCommandFlag = false; // Reset flag after skipping
          // Do nothing, command is skipped
        } else if (pCmd.type === CommandType.TURN_LEFT)
          pRobot.facing = (pRobot.facing + 3) % 4;
        else if (pCmd.type === CommandType.TURN_RIGHT)
          pRobot.facing = (pRobot.facing + 1) % 4;
        else if (pCmd.type === CommandType.MOVE_FORWARD) {
          const delta = DIRECTIONS[pRobot.facing];
          const res = handleRobotMove(
            pRobot,
            {
              x: pRobot.position.x + delta.dx,
              y: pRobot.position.y + delta.dy,
            },
            currentCoins,
            currentHazards,
            [pRobot, ...enemies] // Pass all robots
          );
          pRobot.position = res.pos;
          pRobot.coins += res.collected;
          currentCoins = res.coinsOnBoard;
        }
      }
      setBattle((prev) => ({
        ...prev,
        playerRobot: { ...pRobot },
        coins: [...currentCoins],
      }));
      if (
        checkGameOver({
          ...battle,
          playerRobot: pRobot,
          enemies,
          coins: currentCoins,
          hazards: currentHazards,
        })
      )
        return;
      await new Promise((r) => setTimeout(r, 150));

      if (m < BOT_MAX_COMMANDS) {
        for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
          const enemy = enemies[eIdx];
          const eCmdType = aiSequences[enemy.id]?.[m];
          if (eCmdType) {
            if (enemy.skipCommandFlag) {
              enemy.skipCommandFlag = false; // Reset flag after skipping
              // Do nothing, command is skipped
            } else if (eCmdType === CommandType.TURN_LEFT)
              enemy.facing = (enemy.facing + 3) % 4;
            else if (eCmdType === CommandType.TURN_RIGHT)
              enemy.facing = (enemy.facing + 1) % 4;
            else if (eCmdType === CommandType.MOVE_FORWARD) {
              const delta = DIRECTIONS[enemy.facing];
              const res = handleRobotMove(
                enemy,
                {
                  x: enemy.position.x + delta.dx,
                  y: enemy.position.y + delta.dy,
                },
                currentCoins,
                currentHazards,
                [pRobot, ...enemies] // Pass all robots
              );
              enemy.position = res.pos;
              enemy.coins += res.collected;
              currentCoins = res.coinsOnBoard;
            }
          }
          setBattle((prev) => {
            const newEnemies = [...prev.enemies];
            newEnemies[eIdx] = { ...enemy };
            return { ...prev, enemies: newEnemies, coins: [...currentCoins] };
          });
          if (
            checkGameOver({
              ...battle,
              playerRobot: pRobot,
              enemies,
              coins: currentCoins,
              hazards: currentHazards,
            })
          )
            return;
          await new Promise((r) => setTimeout(r, 150));
        }
      }
    }

    setBattle((p) => ({ ...p, phase: "ENVIRONMENT" }));
    await new Promise((r) => setTimeout(r, 500));

    if (
      checkGameOver({
        ...battle,
        playerRobot: pRobot,
        enemies,
        coins: currentCoins,
        hazards: currentHazards,
      })
    )
      return;

    // Increment Turn Count
    const newTurnCount = battle.turnCount + 1;

    // Coin Spawners Logic
    currentHazards.forEach((h) => {
      if (h.type === "COIN_SPAWNER" && h.interval) {
        if (newTurnCount % h.interval === 0) {
          // Check if coin already exists here
          if (!currentCoins.some((c) => isSamePos(c, h.pos))) {
            currentCoins.push({ ...h.pos });
          }
        }
      }
    });

    let allRobots: RobotState[] = [pRobot, ...enemies];

    // End-of-Turn Hazard Execution Order:
    // 1. PUSHER
    // 2. ROTATOR_CW
    // 3. ROTATOR_CCW
    // 4. SCRAMBLER
    // 5. MAGNET
    const hazardOrder: Hazard["type"][] = [
      "PUSHER",
      "ROTATOR_CW",
      "ROTATOR_CCW",
      "SCRAMBLER",
      "MAGNET",
    ];

    for (const hazardType of hazardOrder) {
      const result = applyHazardOfTypeToRobots(
        allRobots,
        currentCoins,
        battle.hazards,
        [hazardType]
      );
      allRobots = result.robots;
      currentCoins = result.coins;
    }

    pRobot = allRobots[0];
    enemies = allRobots.slice(1);

    setCommandQueue([]);
    setBattle((prev) => ({
      ...prev,
      playerRobot: pRobot,
      enemies: enemies,
      coins: currentCoins,
      phase: "PROGRAMMING",
      turn: Team.PLAYER,
      turnCount: newTurnCount,
    }));
  };

  const winningRobot = [battle.playerRobot, ...battle.enemies].find(
    (r) => r.coins >= COINS_TO_WIN
  );
  const isGameOver = !!winningRobot;

  const resetGame = () => {
    setBattle(initBattle());
    setCommandQueue([]);
  };

  const getTooltipPosition = (x: number, y: number) => {
    const isTop = y < 3; // Top 3 rows, show below
    const isLeft = x < 3; // Left 3 columns, align left
    const isRight = x >= GRID_SIZE - 3; // Right 3 columns, align right

    let containerClass = `absolute z-50 bg-slate-900/95 border border-cyan-500/50 text-cyan-100 text-xs font-bold p-2 rounded shadow-[0_0_10px_rgba(0,0,0,0.8)] w-32 text-center pointer-events-none backdrop-blur-md`;

    // Vertical
    containerClass += isTop ? " top-full mt-2" : " bottom-full mb-2";

    // Horizontal
    if (isLeft) containerClass += " left-0";
    else if (isRight) containerClass += " right-0";
    else containerClass += " left-1/2 -translate-x-1/2";

    let arrowClass = `absolute w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent`;

    // Vertical Arrow (opposite of container placement)
    arrowClass += isTop
      ? " bottom-full border-b-[6px] border-b-cyan-500/50"
      : " top-full border-t-[6px] border-t-cyan-500/50";

    // Horizontal Arrow
    if (isLeft) arrowClass += " left-4";
    else if (isRight) arrowClass += " right-4";
    else arrowClass += " left-1/2 -translate-x-1/2";

    return { containerClass, arrowClass };
  };

  const getTileDescription = (
    pos: Position,
    isWall: boolean,
    isCoin: boolean,
    hazard?: Hazard,
    turnCount?: number // Added turnCount
  ) => {
    if (isWall) return "WALL: Blocks movement.";
    if (hazard) {
      switch (hazard.type) {
        case "COIN_SPAWNER":
          const interval = hazard.interval;
          // Calculate turns left until next spawn: (interval - (turnCount % interval)) % interval
          const turnsLeft = interval && turnCount !== undefined ? (interval - (turnCount % interval)) % interval : undefined;
          let spawnInfo = '';
          // Only add parentheses and value if turnsLeft and interval are valid numbers
          if (turnsLeft !== undefined && interval !== undefined) {
              spawnInfo = `(${turnsLeft}/${interval})`;
          }
          return `SPAWNER: Spawns coin every ${interval} turns. ${spawnInfo}`;
        case "CONVEYOR":
          return "CONVEYOR: Moves when occupied.";
        case "ROTATOR_CW":
          return "ROTATOR CW: 90\u00B0 clockwise spin.";
        case "ROTATOR_CCW":
          return "ROTATOR CCW: 90\u00B0 counter-clockwise spin.";
        case "PUSHER":
          return "PUSHER: Displacement at turn end.";
        case "WARP":
          return "WARP: Teleport.";
        case "SLICK":
          return "OIL SLICK: Slide on contact.";
        case "SCRAMBLER":
          return "SCRAMBLER: Randomizes robot facing at turn end.";
        case "SHOCK":
          return "SHOCK: Removes next command instantly on contact.";
        case "MAGNET":
          return "MAGNET: Pulls adjacent robots at turn end.";
        default:
          return "HAZARD: Be careful.";
      }
    }
    if (isCoin) return "COIN: Collect for points.";
    return "CLEAR: Safe to move.";
  };

  const handleTileClick = (pos: Position) => {
    if (activeTile && isSamePos(activeTile, pos)) {
      setActiveTile(null);
    } else {
      setActiveTile(pos);
    }
  };

  const getHazardIcon = (type: Hazard["type"], dir?: Direction, extra?: any, turnCount?: number) => {
    // Base size to split the difference (~60%)
    const size = "60%";

    switch (type) {
      case "CONVEYOR": // Now represents the immediate conveyor
        return (
          <div
            className="text-emerald-400 flex flex-col items-center w-full h-full justify-center"
            style={{ transform: `rotate(${dir! * 90}deg)` }}
          >
            <Triangle size="25%" fill="currentColor" />
            <Triangle size="25%" fill="currentColor" />
            <Triangle size="25%" fill="currentColor" />
          </div>
        );
      case "COIN_SPAWNER":
        const interval = extra?.interval;
        // Calculate turns left until next spawn: (interval - (turnCount % interval)) % interval
        const turnsLeft = interval && turnCount !== undefined ? (interval - (turnCount % interval)) % interval : undefined;
        return (
          <div className="flex items-center justify-center relative w-full h-full">
            <Circle size="75%" className="text-yellow-600/50" />
            {/* Display turns left / interval if available */}
            {interval !== undefined && turnsLeft !== undefined && (
              <span className="absolute text-[10px] md:text-xs font-bold text-yellow-500">
                {turnsLeft}/{interval}
              </span>
            )}
          </div>
        );
      case "ROTATOR_CW":
        return <RefreshCw size={size} className="text-fuchsia-500" />;
      case "ROTATOR_CCW":
        return <RefreshCcw size={size} className="text-fuchsia-500" />;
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
    <div className="min-h-screen max-h-screen bg-[#020617] flex flex-col items-center justify-between p-2 font-rajdhani overflow-hidden relative">
      
      {/* Waiting for Start Overlay */}
      {isMultiplayer && gameStatus === 'waiting' && (
          <div className="absolute inset-0 z-[60] bg-[#020617]/90 backdrop-blur-md flex flex-col items-center justify-center p-4">
              <div className="max-w-md w-full bg-slate-900 border border-slate-800 p-8 rounded-xl shadow-2xl space-y-6 text-center">
                  <div className="animate-pulse">
                      <h2 className="text-2xl font-orbitron font-black text-cyan-400 uppercase tracking-widest text-center">Tactical Link Established</h2>
                      <p className="text-slate-500 text-xs uppercase tracking-[0.3em] mt-1 text-center">Waiting for Command Initialization</p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 py-4">
                      {[battle.playerRobot, ...battle.enemies].map((p, i) => p && (
                          <div key={i} className="flex items-center gap-2 bg-slate-950 p-2 rounded border border-slate-800/50 text-left">
                              <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: p.color }}></div>
                              <span className="text-[10px] font-bold text-slate-300 truncate">{p.name}</span>
                              {p.role === 'PLAYER_1' && <span className="text-[8px] bg-cyan-900/30 text-cyan-400 px-1 rounded border border-cyan-500/30">HOST</span>}
                          </div>
                      ))}
                  </div>

                  {battle.playerRobot.role === 'PLAYER_1' && (
                      <button 
                        onClick={onStartGame}
                        className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-3 rounded shadow-[0_0_20px_rgba(6,182,212,0.3)] transition-all transform hover:scale-105"
                      >
                        START BATTLE
                      </button>
                  )}

                  <p className="text-[10px] text-slate-600 uppercase font-bold tracking-widest italic text-center">
                      {battle.playerRobot.role === 'PLAYER_1' ? "You are the host. Initialize when ready." : "Waiting for host to initialize battle sequence..."}
                  </p>
                  
                  <button 
                    onClick={() => {
                        // This allows them to "close" the overlay to look at the map/program moves
                        // We'll rely on gameStatus to show it, but maybe we need a local "minimized" state.
                    }}
                    className="text-cyan-500 hover:text-cyan-400 text-[10px] font-black uppercase tracking-widest border-b border-cyan-500/30"
                  >
                    {/* Placeholder for "Close" if we wanted one */}
                  </button>
              </div>
          </div>
      )}

      {/* Top Section: Information & Map */}
      <div className="w-full max-w-7xl flex-grow grid grid-cols-1 lg:grid-cols-4 gap-4 items-stretch overflow-hidden">
        
        {/* History Navigation Bar */}
        {isMultiplayer && history && history.length > 0 && (
          <div className="lg:col-span-4 flex items-center gap-2 bg-slate-900/50 p-2 rounded-lg border border-slate-800/50 overflow-x-auto no-scrollbar">
            <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest px-2 border-r border-slate-800 mr-2">Archive</span>
            
            <button 
              onClick={() => handleViewTurn(-1)}
              className={`px-3 py-1 rounded text-[10px] font-black transition-all ${currentViewTurn === -1 ? 'bg-emerald-500 text-slate-950 shadow-[0_0_10px_rgba(16,185,129,0.3)]' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}
            >
              LIVE
            </button>

            <div className="h-4 w-px bg-slate-800 mx-1" />

            {/* Filter unique turn numbers just in case of server race condition artifacts */}
            {history
              .filter((h, index, self) => index === self.findIndex((t) => t.turnNumber === h.turnNumber))
              .map(h => (
              <button
                key={h.turnNumber}
                onClick={() => handleViewTurn(h.turnNumber)}
                className={`px-3 py-1 rounded text-[10px] font-bold transition-all flex-shrink-0 ${currentViewTurn === h.turnNumber ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800/50 text-slate-500 hover:bg-slate-800'}`}
              >
                TURN {h.turnNumber}
              </button>
            ))}

            {currentViewTurn !== -1 && (
                <div className="ml-auto flex items-center gap-2 pr-2">
                    <span className="text-[10px] font-black text-amber-500 animate-pulse uppercase">Viewing Historical Data</span>
                </div>
            )}
          </div>
        )}

        {/* Center: Scoreboard & Map */}
        <div className="lg:col-span-3 flex flex-col gap-1.5 h-full overflow-hidden">
          <ScoreDisplay battle={battle} playerLockStatus={playerLockStatus} activePlayerId={activeReplayId || undefined} />
          <div className="bg-slate-900 p-1 rounded-lg border border-slate-800 shadow-2xl relative flex-grow flex flex-col items-center justify-center overflow-hidden">
            <BattleStatus battle={battle} />
            <TransformWrapper
              initialScale={1}
              minScale={0.5}
              maxScale={4}
              centerOnInit={true}
              wheel={{ step: 0.1 }}
            >
              {(utils) => (
                <>
                  <div className="absolute z-40 pointer-events-none bottom-4 md:top-4 md:right-4 md:left-auto md:-translate-x-0 md:flex-col flex flex-row gap-2">
                    <div className="md:flex-col pointer-events-auto flex gap-2 bg-slate-900/80 p-1 rounded-md border border-slate-700/50 backdrop-blur-sm flex-row">
                      <button
                        onClick={() => utils.zoomIn()}
                        className="p-1.5 hover:bg-slate-700 rounded text-cyan-400"
                        title="Zoom In"
                      >
                        <ZoomIn size={16} />
                      </button>
                      <button
                        onClick={() => utils.zoomOut()}
                        className="p-1.5 hover:bg-slate-700 rounded text-cyan-400"
                        title="Zoom Out"
                      >
                        <ZoomOut size={16} />
                      </button>
                      <button
                        onClick={() => utils.resetTransform()}
                        className="p-1.5 hover:bg-slate-700 rounded text-cyan-400"
                        title="Reset View"
                      >
                        <Maximize size={16} />
                      </button>
                      <button
                        onClick={() => setShowMobileIntel(true)}
                        className="p-1.5 hover:bg-slate-700 rounded text-cyan-400 lg:hidden"
                        title="Hazard Info"
                      >
                        <Info size={16} />
                      </button>
                      <div className="bg-slate-700/50 w-px self-stretch mx-0.5" />
                      <button
                        onClick={onQuit}
                        className="p-1.5 hover:bg-red-900/50 rounded text-red-400"
                        title="Quit Battle"
                      >
                        <LogOut size={16} />
                      </button>
                    </div>
                  </div>

                  {/* Mobile Hazard Intel Modal */}
                  {showMobileIntel && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm lg:hidden">
                      <div className="bg-slate-900 border border-slate-700 rounded-lg shadow-2xl w-full max-w-xs overflow-hidden">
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
                    contentStyle={{
                      width: "100%",
                      height: "100%",
                    }}
                  >
                    <div
                      className="grid gap-0.5 w-full max-w-[700px]"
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
                          const hazard = battle.hazards.find((h) =>
                            isSamePos(h.pos, pos)
                          );

                          return (
                            <div
                              key={i}
                              onClick={() => handleTileClick(pos)}
                              className={`aspect-square rounded-sm border border-slate-800/10 bg-slate-950 flex items-center justify-center relative overflow-visible transition-all duration-300`}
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
                              {hazard && (
                                <div className="opacity-70 flex items-center justify-center w-full h-full">
                                  {getHazardIcon(hazard.type, hazard.dir, { interval: hazard.interval, }, battle.turnCount)}
                                </div>
                              )}{" "}
                              {isPlayer && (
                                <div
                                  className="absolute top-1/2 left-1/2 z-10 w-4/5 h-4/5 transition-all duration-200"
                                  style={{
                                    transform: `translate(-50%, -50%) rotate(${
                                      battle.playerRobot.facing * 90
                                    }deg)`,
                                  }}
                                >
                                  <div
                                    className="w-full h-full flex items-center justify-center"
                                    style={{
                                      backgroundColor: battle.playerRobot.color === "cyan" ? "#06b6d4" : 
                                                       battle.playerRobot.color === "fuchsia" ? "#e879f9" :
                                                       battle.playerRobot.color === "orange" ? "#fb923c" :
                                                       battle.playerRobot.color === "purple" ? "#a855f7" : battle.playerRobot.color,
                                      borderRadius: "50% 50% 15% 15%",
                                      clipPath:
                                        "polygon(0% 0%, 100% 0%, 100% 100%, 50% 90%, 0% 100%)",
                                      filter:
                                        "drop-shadow(0 0 4px rgba(6,182,212,0.9))",
                                    }}
                                  >
                                    <span
                                      className="text-slate-950 font-black font-orbitron text-lg lg:text-xl flex items-center justify-center"
                                      style={{
                                        transform: `rotate(-${
                                          battle.playerRobot.facing * 90
                                        }deg)`,
                                      }}
                                    >
                                      {battle.playerRobot.name.charAt(0).toUpperCase()}
                                    </span>
                                  </div>
                                </div>
                              )}
                              {enemyRobot && (
                                <div
                                  className="absolute top-1/2 left-1/2 z-10 w-4/5 h-4/5 transition-all duration-200"
                                  style={{
                                    transform: `translate(-50%, -50%) rotate(${
                                      enemyRobot.facing * 90
                                    }deg)`,
                                  }}
                                >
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
                                      filter:
                                        "drop-shadow(0 0 3px rgba(0,0,0,0.5))",
                                    }}
                                  >
                                    <span
                                      className="text-white font-black font-orbitron text-sm lg:text-lg flex items-center justify-center"
                                      style={{
                                        transform: `rotate(-${
                                          enemyRobot.facing * 90
                                        }deg)`,
                                      }}
                                    >
                                      {enemyRobot.name.charAt(0).toUpperCase()}
                                    </span>
                                  </div>
                                </div>
                              )}
                              {activeTile &&
                                isSamePos(activeTile, pos) &&
                                (() => {
                                  const { containerClass, arrowClass } =
                                    getTooltipPosition(x, y);
                                  return (
                                    <div className={containerClass}>
                                      {getTileDescription(
                                        pos,
                                        isWall,
                                        isCoin,
                                        hazard
                                      )}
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
                        // For persistent games (Arcade or Multiplayer)
                        // If it was a singleplayer game, we want to clear it so /arcade creates a new one
                        const res = await fetch(`${API_BASE_URL}/get-game-state/${gameId}`, { 
                            headers: { 'Authorization': `Bearer ${token}` } 
                        });
                        const gameData = await res.json();
                        
                        if (gameData.gameStatus === 'completed' && gameData.isSingleplayer) {
                            // Reset the completed arcade game so a new one starts fresh
                            await fetch(`${API_BASE_URL}/reset-singleplayer-game`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }
                            });
                            navigate('/arcade');
                        } else {
                            navigate('/lobby');
                        }
                    } else {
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

        <div className="hidden lg:flex flex-col space-y-2 h-full overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">
          {/* Navigation Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-3 shadow-lg flex-shrink-0">
            <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] mb-1">Command & Control</h3>
            <div className="flex flex-col gap-2">
              <button 
                onClick={onQuit}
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
                className="flex items-center gap-3 px-3 py-2 bg-slate-800/50 hover:bg-slate-700 text-slate-400 hover:text-slate-200 rounded text-sm font-bold transition-all border border-slate-700/30 hover:border-slate-600 group w-full"
              >
                <div className="p-1.5 bg-slate-900/50 rounded text-slate-500 group-hover:text-cyan-500/50 transition-colors">
                  <Info size={14} />
                </div>
                BATTLE MANUAL
              </a>
            </div>
          </div>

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
            <Log battle={battle} executionLog={executionLog} />
          </Accordion>
        </div>
      </div>

      {/* Bottom Dashboard: Programming Controls */}
      <ProgramCommands
        commandQueue={commandQueue}
        setCommandQueue={setCommandQueue}
        addToQueue={addToQueue}
        executeTurn={executeTurn}
        battle={battle}
        isGameOver={isGameOver}
      />
    </div>
  );
};

export default BattleArena;