import React, { useState } from "react";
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
} from "../../constants";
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
  LogOut,
  Info,
  Logs,
  X,
} from "lucide-react";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
import ScoreDisplay from "./ScoreDisplay";
import { Log } from "./Log";
import { ProgramCommands } from "./ProgramCommands";
import { FieldStatus } from "./FieldStatus";
import { BattleStatus } from "./BattleStatus";
import { Accordion } from "./Accordion";
import { HazardIntelContent } from "./HazardIntelContent";

// --- Battle Arena Component ---
const BattleArena: React.FC<{ onQuit: () => void }> = ({ onQuit }) => {
  const [showMobileIntel, setShowMobileIntel] = useState(false); // State for mobile modal
  const [activeTile, setActiveTile] = useState<Position | null>(null); // State for active tile tooltip

  // Helper to generate board elements and render them
  const generateBoardElements = () => {
    const walls: Position[] = [];
    const coins: Position[] = [];
    const hazards: Hazard[] = [];

    const robotStarts: Position[] = [
      { x: 0, y: 0 },
      { x: GRID_SIZE - 1, y: 0 },
      { x: 0, y: GRID_SIZE - 1 },
      { x: GRID_SIZE - 1, y: GRID_SIZE - 1 },
    ];

    const occupied = (p: Position) =>
      walls.some((w) => isSamePos(w, p)) ||
      coins.some((c) => isSamePos(c, p)) ||
      hazards.some((h) => isSamePos(h.pos, p)) ||
      robotStarts.some((rs) => isSamePos(rs, p));

    // Helper to add hazards without overlapping occupied spots
    const addHazard = (
      type: Hazard["type"],
      pos: Position,
      extraProps?: Partial<Hazard>
    ) => {
      if (!occupied(pos)) {
        hazards.push({ type, pos, ...(extraProps || {}) });
        return true;
      }
      return false;
    };

    // Helper to generate a random position
    const getRandomPos = () => ({
      x: Math.floor(Math.random() * GRID_SIZE),
      y: Math.floor(Math.random() * GRID_SIZE),
    });

    // Helper to add multiple hazards of a specific type
    const addHazards = (
      type: Hazard["type"],
      count: number,
      extraPropsFactory: () => Partial<Hazard>
    ) => {
      let added = 0;
      let attempts = 0;
      while (added < count && attempts < 200) {
        const pos = getRandomPos();
        if (addHazard(type, pos, extraPropsFactory())) {
          added++;
        }
        attempts++;
      }
    };

    // 1. Walls (Minimal)
    for (let i = 0; i < GRID_SIZE * GRID_SIZE * 0.05; i++) {
      const pos = getRandomPos();
      if (!occupied(pos)) {
        // Ensure wall is not placed on an occupied spot
        walls.push(pos); // Add wall position to the walls array
      }
    }

    // 2. Initial Coins (Increased Frequency)
    while (coins.length < 25) {
      // Increased from 12 to 25
      const pos = getRandomPos();
      if (!occupied(pos)) coins.push(pos);
    }

    // 3. Conveyor Chains (Prioritized)
    const addConveyorChain = (length: number) => {
      let currentPos = getRandomPos();
      let currentChainPushDir: Direction = Math.floor(
        Math.random() * 4
      ) as Direction; // Direction the conveyor at currentPos would push
      let attempts = 0;

      // Find initial unoccupied spot
      while (occupied(currentPos) && attempts < 100) {
        currentPos = getRandomPos();
        attempts++;
      }
      if (attempts === 100) return; // Could not find a starting spot

      for (let i = 0; i < length; i++) {
        let chosenNextPos: Position | null = null;
        let chosenPushDir: Direction | null = null;

        // Option 1: Try to move straight
        let potentialNextPosStraight = {
          x: currentPos.x + DIRECTIONS[currentChainPushDir].dx,
          y: currentPos.y + DIRECTIONS[currentChainPushDir].dy,
        };
        if (
          potentialNextPosStraight.x >= 0 &&
          potentialNextPosStraight.x < GRID_SIZE &&
          potentialNextPosStraight.y >= 0 &&
          potentialNextPosStraight.y < GRID_SIZE &&
          !occupied(potentialNextPosStraight)
        ) {
          chosenNextPos = potentialNextPosStraight;
          chosenPushDir = currentChainPushDir;
        }

        // Option 2 & 3: Try turning left or right if straight is not possible
        if (!chosenNextPos) {
          const turnOptions: Direction[] = [
            (currentChainPushDir + 3) % 4,
            (currentChainPushDir + 1) % 4,
          ]; // CCW, CW
          for (const turnDir of turnOptions) {
            const potentialNextPosTurn = {
              x: currentPos.x + DIRECTIONS[turnDir].dx,
              y: currentPos.y + DIRECTIONS[turnDir].dy,
            };
            if (
              potentialNextPosTurn.x >= 0 &&
              potentialNextPosTurn.x < GRID_SIZE &&
              potentialNextPosTurn.y >= 0 &&
              potentialNextPosTurn.y < GRID_SIZE &&
              !occupied(potentialNextPosTurn)
            ) {
              chosenNextPos = potentialNextPosTurn;
              chosenPushDir = turnDir; // Update push direction for the current conveyor to match the turn
              break; // Found a valid turn
            }
          }
        }

        if (chosenNextPos === null || chosenPushDir === null) {
          // If this is the last tile or chain cannot extend, add conveyor pointing in currentChainPushDir and break
          addHazard("CONVEYOR", currentPos, { dir: currentChainPushDir });
          break;
        } else {
          // Add conveyor at current position, pointing towards the chosen next step
          addHazard("CONVEYOR", currentPos, { dir: chosenPushDir });

          currentPos = chosenNextPos;
          currentChainPushDir = chosenPushDir; // Update for the *next* iteration
        }
      }
    };

    // Generate several conveyor chains
    const numChains = 3; // Number of chains
    for (let i = 0; i < numChains; i++) {
      addConveyorChain(Math.floor(Math.random() * 5) + 3); // Length 3-7
    }

    // 4. Other Forced Hazards (Specific Types)
    // Coin Spawners (Decreased Frequency)
    addHazards("COIN_SPAWNER", 5, () => ({
      // Decreased from 12 to 5
      interval: Math.random() > 0.5 ? 5 : 7, // Changed from 2/3 to 5/7
    }));

    // Rotators
    addHazards("ROTATOR_CW", 4, () => ({}));
    addHazards("ROTATOR_CCW", 4, () => ({}));

    addHazards("PUSHER", 6, () => ({
      dir: Math.floor(Math.random() * 4) as Direction,
    }));
    addHazards("SLICK", 8, () => ({}));
    addHazards("SCRAMBLER", 6, () => ({}));
    addHazards("SHOCK", 6, () => ({}));
    addHazards("MAGNET", 4, () => ({}));
    addHazards("WARP", 6, () => ({})); // Added WARP as a general hazard

    // 5. Fill ALL remaining empty spots with random hazards
    for (let x = 0; x < GRID_SIZE; x++) {
      for (let y = 0; y < GRID_SIZE; y++) {
        const pos = { x, y };
        if (!occupied(pos)) {
          const rand = Math.random();
          if (rand < 0.2) {
            // Pusher
            addHazard("PUSHER", pos, {
              dir: Math.floor(Math.random() * 4) as Direction,
            });
          } else if (rand < 0.4) {
            // Rotator
            addHazard(Math.random() > 0.5 ? "ROTATOR_CW" : "ROTATOR_CCW", pos);
          } else if (rand < 0.55) {
            // Slick
            addHazard("SLICK", pos);
          } else if (rand < 0.75) {
            // Scrambler
            addHazard("SCRAMBLER", pos);
          } else {
            // SHOCK
            addHazard("SHOCK", pos);
          }
        }
      }
    }

    return { walls, coins, hazards };
  };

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

  // --- Helper functions and state from the original BattleArena component ---
  const [battle, setBattle] = useState<BattleState>(initBattle());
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

      if (hazard?.type === "CONVEYOR") {
        slideDir = hazard.dir;
      } else if (hazard?.type === "SLICK") {
        slideDir = robot.facing; // Maintain momentum
      } else if (hazard?.type === "WARP") {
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
    <div className="min-h-screen max-h-screen bg-[#020617] flex flex-col items-center justify-between p-2 font-rajdhani overflow-hidden">
      {/* Top Section: Information & Map */}
      <div className="w-full max-w-7xl flex-grow grid grid-cols-1 lg:grid-cols-4 gap-4 items-start overflow-hidden">
        {/* Center: Scoreboard & Map */}
        <div className="lg:col-span-3 flex flex-col gap-1.5 h-full">
          <ScoreDisplay battle={battle} />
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
                                    className="w-full h-full bg-cyan-500 flex items-center justify-center"
                                    style={{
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
                                      α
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
                                        enemyRobot.color === "fuchsia"
                                          ? "#e879f9"
                                          : enemyRobot.color === "orange"
                                          ? "#fb923c"
                                          : "#a855f7",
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
                                      {enemyRobot.name === "SIGMA"
                                        ? "Σ"
                                        : enemyRobot.name === "OMEGA"
                                        ? "Ω"
                                        : "Δ"}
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
                  onClick={resetGame}
                  className="bg-cyan-500 hover:bg-cyan-400 text-black font-orbitron font-bold py-2 px-8 rounded-sm transition-all uppercase neon-glow-cyan transform hover:scale-105 active:scale-95 text-base"
                >
                  REBOOT
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="hidden lg:block space-y-2">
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
            <Log battle={battle} />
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
