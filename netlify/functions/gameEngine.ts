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
import { eq, and, exists, sql } from "drizzle-orm";
import { executeTurn } from "../../src/game/rules";
import { normalizeSpecialMoves } from "../../src/game/specials";
import { normalizeCardHandSize, normalizeEnabledCards, resolveEnabledCards, parseProgramSubmission, publicRobot } from "../../src/game/cards";
import { sendPushToUsers } from "./utils/push";
import { withoutPresentViewers } from "./utils/presence";
import { gameEnvironmentOf } from "./utils/gameEnvironment";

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
      role: p.team,
      team: rs.team || Team.PLAYER,
      name: rs.name ? rs.name : `Robot ${p.id}`,
      dbId: p.id,
      userId: p.userId || undefined,
    };
  });

  if (robots.length === 0) {
    return {
      updatedRobots: [],
      updatedCoins: currentCoins,
      updatedHazards: hazards,
      updatedBullets: gameSettings.bullets || [],
      updatedMines: gameSettings.mines || [],
      executionLog: [],
      executionOrder,
      gameStatus: 'active',
    };
  }

  // 4. Build allMoves record for executeTurn
  const allMoves: Record<string, any> = {};
  for (const m of moves) {
    // Bare command array (legacy) or {commands, cardTrashId}.
    allMoves[m.playerId.toString()] = parseProgramSubmission(m.moves);
  }

  // 5. Construct BattleState
  const battleState: BattleState = {
    gridSize,
    coinsToWin,
    turnSequencing: "INTERLEAVED",
    specialMoves: normalizeSpecialMoves(gameSettings.specialMoves),
    cardHandSize: normalizeCardHandSize(gameSettings.cardHandSize),
    enabledCards: resolveEnabledCards(gameSettings.enabledCards, gameSettings.specialMoves),
    bullets: gameSettings.bullets || [],
    mines: gameSettings.mines || [],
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
    "INTERLEAVED"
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
          dbId: r.dbId,
          userId: r.userId,
          name: r.name,
          position: { ...r.position },
          facing: r.facing,
          coins: r.coins,
          currentHp: r.currentHp,
          maxHp: r.maxHp,
          color: r.color,
          skipCommandFlag: r.skipCommandFlag,
          shieldActive: r.shieldActive ?? false,
          drainedSlots: r.drainedSlots ?? 0,
          cardCount: Array.isArray(r.cardHand) ? r.cardHand.length : (r.cardCount ?? 0),
          team: r.team,
          avatarUrl: r.avatarUrl ?? null,
          patternScale: r.patternScale ?? null,
          patternBg: r.patternBg ?? null,
          patternFg: r.patternFg ?? null,
          patternPreset: r.patternPreset ?? null,
          robotShape: r.robotShape ?? null,
          role: (r as any).role || p?.team,
        };
      }),
      coins: [...currentCoins],
      walls: walls.map((w: Position) => ({ ...w })),
      hazards: hazards.map((h: Hazard) => ({
        ...h,
        pos: { ...h.pos },
        ...(h.targetPos ? { targetPos: { ...h.targetPos } } : {}),
      })),
      bullets: (gameSettings.bullets || []).map((b: any) => ({ ...b, pos: { ...b.pos } })),
      mines: (gameSettings.mines || []).map((m: any) => ({ ...m, pos: { ...m.pos } })),
      gameStatus: getFrameGameStatus(robots),
    },
    ...snapshots.map((s) => ({
      ...s,
      gameStatus: getFrameGameStatus(s.robots),
      robots: s.robots.map((r) => {
        const p = players.find((pl) => pl.id.toString() === r.id);
        return publicRobot({
          ...r,
          role: (r as any).role || p?.team,
        });
      }),
    })),
  ];

  return {
    updatedRobots: players.map((p) => {
      const robot = allUpdatedRobots.find((r) => r.id === p.id.toString());
      if (robot) {
        const { dbId, userId, ...cleanRobot } = robot as any;
        cleanRobot.role = p.team;
        return { dbId: p.id, robotState: cleanRobot };
      }
      return { dbId: p.id, robotState: JSON.parse(p.robotState) };
    }),
    updatedCoins: finalState.coins,
    updatedHazards: finalState.hazards,
    updatedBullets: finalState.bullets || [],
    updatedMines: finalState.mines || [],
    executionLog,
    executionOrder,
    gameStatus,
  };
}

/**
 * Orchestrates the full turn execution process.
 *
 * The functions run on drizzle's neon-http driver, which is stateless and
 * throws on db.transaction(). db.batch() is the supported equivalent: Neon
 * executes the whole array as one server-side transaction, so the writes
 * below land together or not at all.
 *
 * Because a batch cannot branch on intermediate results, the first query is
 * an atomic claim (compare-and-swap on currentTurn) and every following
 * write is guarded on that claim having landed: it only applies while the
 * game row shows the next turn number and this execution's log. If another
 * executor claimed the turn first, the claim updates zero rows, the guards
 * keep the robot/turn-result writes from applying, and we report false.
 * (If the winning executor produced an identical log, the guarded robot
 * writes are idempotent and the turn-result insert is suppressed by its
 * NOT EXISTS check, so the outcome is still exactly one execution.)
 */
export async function processTurnExecution(
    db: any,
    gameId: number,
    turnNumber: number,
    allPlayers: any[],
    submittedMoves: any[]
) {
    const latestGame = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];

    if (!latestGame || latestGame.currentTurn !== turnNumber) {
        console.log(`[PROCESS TURN ${gameId}] Execution skipped: Turn ${turnNumber} already processed.`);
        return false;
    }

    console.log(`[PROCESS TURN ${gameId}] Attempting Execution for Turn ${turnNumber}...`);

    const settings = JSON.parse(latestGame.settings);
    const isTest = settings.isTest || false;

    const { updatedRobots, updatedCoins, updatedHazards, updatedBullets, updatedMines, executionLog, executionOrder, gameStatus } = await executeMultiplayerTurn({ ...latestGame, isTest }, allPlayers, submittedMoves);

    settings.coins = updatedCoins;
    settings.hazards = updatedHazards;
    settings.bullets = updatedBullets;
    settings.mines = updatedMines;
    settings.turnSequencing = "INTERLEAVED";

    const executionLogJson = JSON.stringify(executionLog);

    const orderedMoves = executionOrder.map((m: any) => {
        const updated = updatedRobots.find((u: any) => u.dbId === m.playerId);
        const p = allPlayers.find(ap => ap.id === m.playerId);
        const robotState = p ? JSON.parse(p.robotState) : {};
        return {
            playerId: m.playerId.toString(),
            name: updated?.robotState?.name || (robotState.name ? robotState.name : `Robot ${m.playerId}`),
            moves: parseProgramSubmission(m.moves).commands,
            lockedAt: m.lockedAt
        };
    });
    const movesDataJson = JSON.stringify(orderedMoves);

    // True only while the game row carries this execution's claim.
    const claimLanded = () => db.select({ one: sql`1` }).from(schema.games).where(and(
        eq(schema.games.gameId, gameId),
        eq(schema.games.currentTurn, turnNumber + 1),
        eq(schema.games.executionLog, executionLogJson)
    ));

    const results = await db.batch([
        // Atomic claim: only the executor that moves currentTurn past
        // turnNumber wins; everyone else updates zero rows.
        db.update(schema.games)
            .set({
                status: gameStatus,
                currentTurn: latestGame.currentTurn + 1,
                lastTurnAt: new Date(),
                updatedAt: new Date(),
                settings: JSON.stringify(settings),
                executionLog: executionLogJson
            })
            .where(and(
                eq(schema.games.gameId, gameId),
                eq(schema.games.currentTurn, turnNumber)
            ))
            .returning({ updatedId: schema.games.gameId }),
        ...updatedRobots.map((update: any) =>
            db.update(schema.gamePlayers)
                .set({ robotState: JSON.stringify(update.robotState) })
                .where(and(
                    eq(schema.gamePlayers.id, update.dbId),
                    exists(claimLanded())
                ))
        ),
        db.execute(sql`
            insert into ${schema.turnResults} (game_id, turn_number, execution_log, moves_data)
            select ${gameId}, ${turnNumber}, ${executionLogJson}, ${movesDataJson}
            where exists (
                select 1 from ${schema.games}
                where ${schema.games.gameId} = ${gameId}
                  and ${schema.games.currentTurn} = ${turnNumber + 1}
                  and ${schema.games.executionLog} = ${executionLogJson}
            )
            and not exists (
                select 1 from ${schema.turnResults}
                where ${schema.turnResults.gameId} = ${gameId}
                  and ${schema.turnResults.turnNumber} = ${turnNumber}
            )
        `),
    ]);

    if (!results[0] || results[0].length === 0) {
        console.log(`[PROCESS TURN ${gameId}] Race condition detected: Turn ${turnNumber} already incremented.`);
        return false;
    }

    console.log(`[PROCESS TURN ${gameId}] Turn ${turnNumber} complete. Final Status: ${gameStatus}`);
    // Exactly one of these per executed turn (the claim above is the
    // gate): game over, or the next program is ready. Individual
    // lock-ins never push.
    const humanIds = await withoutPresentViewers(db, gameId, allPlayers.filter((p: any) => p.userId).map((p: any) => p.userId));
    const gameLabel = latestGame.name || `Game #${gameId}`;
    const gameUrl = `/game/${latestGame.publicId || gameId}`;
    if (gameStatus === "completed") {
        await sendPushToUsers(db, humanIds, "game_end", {
            title: "Mission complete",
            body: `${gameLabel} has ended. See the final standings and playback.`,
            url: gameUrl,
            tag: `game-end-${gameId}`,
            environment: gameEnvironmentOf(latestGame),
        });
    } else {
        await sendPushToUsers(db, humanIds, "turn_ready", {
            title: "Turn ready",
            body: `Everyone locked in for ${gameLabel}. Turn ${turnNumber + 1} is ready to program.`,
            url: gameUrl,
            tag: `turn-ready-${gameId}-${turnNumber + 1}`,
            environment: gameEnvironmentOf(latestGame),
        });
    }
    return true;
}
