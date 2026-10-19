import {
  RobotState,
  Direction,
  Hazard,
  Position,
  CommandType,
  Command,
  Team,
  BattleState,
} from "../../src/types";
import { DIRECTIONS, isSamePos, GRID_SIZE } from "../../src/game/utils";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import { executeTurn } from "../../src/game/rules";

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
  const currentCoins = [...(gameSettings.coins || [])];
  const hazards = gameSettings.hazards || [];
  const walls = gameSettings.walls || [];
  const coinsToWin = gameSettings.coinsToWin || 10;
  const gridSize = gameSettings.gridSize || GRID_SIZE;

  // 1. Sort execution order based on move locking time
  const executionOrder = moves
    .filter((m) => m.lockedAt)
    .sort((a, b) => new Date(a.lockedAt).getTime() - new Date(b.lockedAt).getTime());

  // 2. Order players by execution order, followed by players who didn't move
  const orderedPlayers = [
    ...executionOrder.map((m) => players.find((p) => p.id === m.playerId)).filter(Boolean),
    ...players.filter((p) => !executionOrder.some((m) => m.playerId === p.id)),
  ];

  // 3. Prepare Robot States with serial ID matching players
  const robots: RobotState[] = orderedPlayers.map((p) => {
    const rs = JSON.parse(p.robotState);
    return {
      ...rs,
      id: p.id.toString(),
      role: rs.role || p.team,
      dbId: p.id,
      userId: p.userId,
    };
  });

  if (robots.length === 0) {
    return {
      updatedRobots: [],
      updatedCoins: currentCoins,
      updatedHazards: hazards,
      executionLog: [],
      executionOrder,
      gameStatus: 'active',
    };
  }

  // 4. Build allMoves record for executeTurn
  const allMoves: Record<string, Command[]> = {};
  for (const m of moves) {
    allMoves[m.playerId.toString()] = JSON.parse(m.moves);
  }

  // 5. Construct BattleState
  const battleState: BattleState = {
    gridSize,
    coinsToWin,
    turnSequencing: gameSettings.turnSequencing || "SEQUENTIAL",
    turn: Team.PLAYER,
    phase: "PROGRAMMING",
    isThinking: false,
    walls,
    coins: currentCoins,
    hazards,
    turnCount: game.currentTurn,
    playerRobot: robots[0],
    enemies: robots.slice(1),
    isTest,
  };

  // 6. Execute turn using shared rules
  const { finalState, snapshots } = executeTurn(
    battleState,
    allMoves,
    isTest,
    gameSettings.turnSequencing || "SEQUENTIAL"
  );

  const allUpdatedRobots = [finalState.playerRobot, ...finalState.enemies];
  const winner = allUpdatedRobots.find((r) => r.coins >= coinsToWin);
  const gameStatus = winner ? 'completed' : 'active';
  const getFrameGameStatus = (frameRobots: RobotState[]) =>
    frameRobots.some((robot) => robot.coins >= coinsToWin) ? 'completed' : 'active';

  // 7. Format executionLog snapshots with gameStatus and robot roles
  const executionLog = [
    {
      reason: "INITIAL",
      robots: robots.map((r) => {
        const p = players.find((pl) => pl.id.toString() === r.id);
        return {
          id: r.id,
          name: r.name,
          position: { ...r.position },
          facing: r.facing,
          coins: r.coins,
          currentHp: r.currentHp,
          maxHp: r.maxHp,
          color: r.color,
          skipCommandFlag: r.skipCommandFlag,
          role: (r as any).role || p?.team,
        };
      }),
      coins: [...currentCoins],
      gameStatus: getFrameGameStatus(robots),
    },
    ...snapshots.map((s) => ({
      ...s,
      gameStatus: getFrameGameStatus(s.robots),
      robots: s.robots.map((r) => {
        const p = players.find((pl) => pl.id.toString() === r.id);
        return {
          ...r,
          role: (r as any).role || p?.team,
        };
      }),
    })),
  ];

  return {
    updatedRobots: players.map((p) => {
      const robot = allUpdatedRobots.find((r) => r.id === p.id.toString());
      if (robot) {
        const { dbId, userId, role, ...cleanRobot } = robot as any;
        return { dbId: p.id, robotState: cleanRobot };
      }
      return { dbId: p.id, robotState: JSON.parse(p.robotState) };
    }),
    updatedCoins: finalState.coins,
    updatedHazards: finalState.hazards,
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
                name: robotState.name || "Unknown",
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
