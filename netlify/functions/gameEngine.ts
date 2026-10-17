import {
  RobotState,
  Direction,
  Hazard,
  Position,
  CommandType,
  Command,
  Team,
} from "../../src/types";
import { DIRECTIONS, isSamePos, GRID_SIZE } from "../../src/game/utils";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import { processRobotMove, applyEndOfTurnRules, resolveMagnets, updateSpawners, ExecutionPhase } from "../../src/game/rules";

/**
 * Executes a full turn for a multiplayer game using shared rules.
 */
export async function executeMultiplayerTurn(
  game: any,
  players: any[],
  moves: any[]
) {
  const gameSettings = JSON.parse(game.settings);
  const isTest = gameSettings.isTest || false;
  let currentCoins = [...(gameSettings.coins || [])];
  const hazards = gameSettings.hazards || [];
  const walls = gameSettings.walls || [];
  const coinsToWin = gameSettings.coinsToWin || 10;
  const gridSize = gameSettings.gridSize || GRID_SIZE;
  let gameStatus = 'active';

  // 1. Prepare Robot States with serial ID
  let robots: RobotState[] = players.map((p) => {
    const rs = JSON.parse(p.robotState);
    return {
      ...rs,
      id: p.id.toString(),
      dbId: p.id,
      userId: p.userId || undefined,
      role: p.team,
      team: rs.team || Team.PLAYER,
      name: rs.name ? rs.name : `Robot ${p.id}`,
    };
  });

  // 2. Sort execution order based on move locking time
  const executionOrder = moves
    .filter((m) => m.lockedAt)
    .sort((a, b) => new Date(a.lockedAt).getTime() - new Date(b.lockedAt).getTime());

  const executionLog: any[] = [];

  const pushSnapshot = (reason: string, activePlayerId?: string, commandType?: string, commandIndex?: number, phase?: string) => {
    const winner = robots.find(r => r.coins >= coinsToWin);
    if (winner) gameStatus = 'completed';

    executionLog.push({
      reason,
      phase: phase || (reason === "INITIAL" ? undefined : "ROBOT_COMMANDS"),
      activePlayerId,
      commandType,
      commandIndex,
      gameStatus,
      robots: robots.map((r) => ({
        id: r.id,
        dbId: r.dbId,
        userId: r.userId,
        name: r.name,
        position: { ...r.position },
        facing: r.facing,
        coins: r.coins,
        currentHp: r.currentHp,
        maxHp: r.maxHp,
        color: r.color,
        shape: r.shape,
        symbol: r.symbol,
        skipCommandFlag: r.skipCommandFlag,
        role: (r as any).role || players.find(p => p.id === (r as any).dbId)?.team
      })),
      coins: [...currentCoins],
    });
  };

  pushSnapshot("INITIAL");

  // Update spawners at START of execution
  updateSpawners(
    { hazards, robots, coins: currentCoins, turnCount: game.currentTurn, gridSize },
    (reason, activeId, type, phase) => pushSnapshot(reason, activeId, type, undefined, phase)
  );

  const executePlayerCommand = (moveData: any, cmdIdx: number) => {
    const robot = robots.find((r) => (r as any).dbId === moveData.playerId);
    if (!robot) return;
    const playerMoves: Command[] = JSON.parse(moveData.moves);
    const cmd = playerMoves[cmdIdx];
    if (!cmd) return;

    if (robot.skipCommandFlag) {
      robot.skipCommandFlag = false;
      pushSnapshot("Skipped", robot.id, "SKIP", cmdIdx);
    } else if (cmd.type === CommandType.TURN_LEFT) {
      robot.facing = (robot.facing + 3) % 4;
      pushSnapshot(`Turned Left`, robot.id, cmd.type, cmdIdx);
    } else if (cmd.type === CommandType.TURN_RIGHT) {
      robot.facing = (robot.facing + 1) % 4;
      pushSnapshot(`Turned Right`, robot.id, cmd.type, cmdIdx);
    } else if (cmd.type === CommandType.MOVE_FORWARD) {
      const delta = DIRECTIONS[robot.facing];
      processRobotMove(robot, { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy }, {
          walls, hazards, allRobots: robots, coins: currentCoins, isTest, turnCount: game.currentTurn, gridSize
      }, (reason, activeId, type, phase) =>
        pushSnapshot(reason, activeId, type, cmdIdx, phase || "ON_MOVE"));
    } else if (cmd.type === CommandType.STAY) {
      pushSnapshot(`Stayed`, robot.id, cmd.type, cmdIdx);
    }

    if (robot.coins >= coinsToWin) gameStatus = 'completed';
  };

  const resolvePlayerMagnets = (phase: ExecutionPhase) => resolveMagnets(
    { walls, hazards, allRobots: robots, coins: currentCoins, isTest, turnCount: game.currentTurn, gridSize },
    (reason, activeId, type, eventPhase) =>
      pushSnapshot(reason, activeId, type, undefined, eventPhase || phase),
    phase
  );

  // 3. Execute commands in the selected turn order
  if (gameSettings.turnSequencing === "INTERLEAVED") {
    const movesByPlayer = executionOrder.map((moveData) => ({
      moveData,
      moves: JSON.parse(moveData.moves) as Command[]
    }));
    const maxCommands = Math.max(0, ...movesByPlayer.map(({ moves }) => moves.length));
    for (let cmdIdx = 0; cmdIdx < maxCommands && gameStatus !== 'completed'; cmdIdx++) {
      for (const { moveData, moves } of movesByPlayer) {
        if (gameStatus === 'completed') break;
        if (!moves[cmdIdx]) continue;
        executePlayerCommand(moveData, cmdIdx);
        resolvePlayerMagnets("AFTER_ROBOT_COMMAND");
      }
    }
  } else {
    for (const moveData of executionOrder) {
      if (gameStatus === 'completed') break;
      const playerMoves: Command[] = JSON.parse(moveData.moves);
      for (let cmdIdx = 0; cmdIdx < playerMoves.length; cmdIdx++) {
        executePlayerCommand(moveData, cmdIdx);
        if (gameStatus === 'completed') break;
      }
      // Check magnets after each player's full sequence
      resolvePlayerMagnets("AFTER_ROBOT_SEQUENCE");
    }
  }

  // 4. End of Turn Rules
  if (gameStatus !== 'completed') {
    applyEndOfTurnRules(robots, { walls, hazards, turnCount: game.currentTurn, coins: currentCoins, isTest, gridSize }, (reason, activeId, type, phase) => pushSnapshot(reason, activeId, type, undefined, phase || "GLOBAL_TURN_END"));
  }

  return {
    updatedRobots: robots.map((r) => {
      const { dbId, userId, ...cleanRobot } = r as any;
      return { dbId, robotState: cleanRobot };
    }),
    updatedCoins: currentCoins,
    updatedHazards: hazards,
    executionLog,
    executionOrder,
    gameStatus,
  };
}

/**
 * Orchestrates the full turn execution process.
 */
export async function processTurnExecution(
    db: any,
    gameId: number,
    turnNumber: number,
    allPlayers: any[],
    submittedMoves: any[]
) {
    return await db.transaction(async (tx: any) => {
        const latestGame = (await tx.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];
    
        if (!latestGame || latestGame.currentTurn !== turnNumber) {
            console.log(`[PROCESS TURN ${gameId}] Execution skipped: Turn ${turnNumber} already processed.`);
            return false;
        }

        console.log(`[PROCESS TURN ${gameId}] Attempting Execution for Turn ${turnNumber}...`);

        const settings = JSON.parse(latestGame.settings);
        const isTest = settings.isTest || false;

        const { updatedRobots, updatedCoins, updatedHazards, executionLog, executionOrder, gameStatus } = await executeMultiplayerTurn({ ...latestGame, isTest }, allPlayers, submittedMoves);

        settings.coins = updatedCoins;
        settings.hazards = updatedHazards;

        const atomicUpdate = await tx.update(schema.games)
            .set({ 
                status: gameStatus,
                currentTurn: latestGame.currentTurn + 1,
                lastTurnAt: new Date(),
                updatedAt: new Date(),
                settings: JSON.stringify(settings),
                executionLog: JSON.stringify(executionLog)
            })
            .where(and(
                eq(schema.games.gameId, gameId),
                eq(schema.games.currentTurn, turnNumber)
            ))
            .returning({ updatedId: schema.games.gameId });

        if (atomicUpdate.length === 0) {
            console.log(`[PROCESS TURN ${gameId}] Race condition detected: Turn ${turnNumber} already incremented.`);
            return false;
        }

        for (const update of updatedRobots) {
            await tx.update(schema.gamePlayers)
                .set({ robotState: JSON.stringify(update.robotState) })
                .where(eq(schema.gamePlayers.id, update.dbId));
        }
    
        const orderedMoves = executionOrder.map((m: any) => {
            const p = allPlayers.find(ap => ap.id === m.playerId);
            const robotState = p ? JSON.parse(p.robotState) : {};
            return {
                playerId: m.playerId.toString(),
                name: robotState.name ? robotState.name : `Robot ${m.playerId}`,
                moves: JSON.parse(m.moves),
                lockedAt: m.lockedAt
            };
        });

        await tx.insert(schema.turnResults).values({
            gameId: gameId,
            turnNumber: turnNumber,
            executionLog: JSON.stringify(executionLog),
            movesData: JSON.stringify(orderedMoves)
        });

        console.log(`[PROCESS TURN ${gameId}] Turn ${turnNumber} complete. Final Status: ${gameStatus}`);
        return true;
    });
}
