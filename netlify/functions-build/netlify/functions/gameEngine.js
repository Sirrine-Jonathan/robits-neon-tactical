import { CommandType, } from "../../types.js";
import { DIRECTIONS, COINS_TO_WIN } from "../../constants.js";
import * as schema from "../../db/schema.js";
import { eq, and } from "drizzle-orm";
import { processRobotMove, applyEndOfTurnRules } from "../../src/game/rules.js";
/**
 * Executes a full turn for a multiplayer game using shared rules.
 */
export async function executeMultiplayerTurn(game, players, moves) {
    const gameSettings = JSON.parse(game.settings);
    const isTest = gameSettings.isTest || false;
    let currentCoins = [...(gameSettings.coins || [])];
    const hazards = gameSettings.hazards || [];
    const walls = gameSettings.walls || [];
    let gameStatus = 'active';
    // 1. Prepare Robot States with serial ID
    let robots = players.map((p) => {
        const rs = JSON.parse(p.robotState);
        return {
            ...rs,
            id: p.id.toString(),
            dbId: p.id,
            userId: p.userId,
        };
    });
    // 2. Sort execution order based on move locking time
    const executionOrder = moves
        .filter((m) => m.lockedAt)
        .sort((a, b) => new Date(a.lockedAt).getTime() - new Date(b.lockedAt).getTime());
    const executionLog = [];
    const pushSnapshot = (reason, activePlayerId, commandType) => {
        const winner = robots.find(r => r.coins >= COINS_TO_WIN);
        if (winner)
            gameStatus = 'completed';
        executionLog.push({
            reason,
            activePlayerId,
            commandType,
            gameStatus,
            robots: robots.map((r) => ({
                id: r.id,
                name: r.name,
                position: { ...r.position },
                facing: r.facing,
                coins: r.coins,
                currentHp: r.currentHp,
                maxHp: r.maxHp,
                color: r.color,
                skipCommandFlag: r.skipCommandFlag,
                role: r.role || players.find(p => p.id === r.dbId)?.team
            })),
            coins: [...currentCoins],
        });
    };
    pushSnapshot("INITIAL");
    // 3. Sequential Execution
    for (const moveData of executionOrder) {
        if (gameStatus === 'completed')
            break;
        const robot = robots.find((r) => r.dbId === moveData.playerId);
        if (!robot)
            continue;
        const playerMoves = JSON.parse(moveData.moves);
        for (const cmd of playerMoves) {
            if (cmd.type === CommandType.TURN_LEFT) {
                robot.facing = (robot.facing + 3) % 4;
                pushSnapshot(`Turned Left`, robot.id, cmd.type);
            }
            else if (cmd.type === CommandType.TURN_RIGHT) {
                robot.facing = (robot.facing + 1) % 4;
                pushSnapshot(`Turned Right`, robot.id, cmd.type);
            }
            else if (cmd.type === CommandType.MOVE_FORWARD) {
                const delta = DIRECTIONS[robot.facing];
                processRobotMove(robot, { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy }, {
                    walls, hazards, allRobots: robots, coins: currentCoins, isTest
                }, pushSnapshot);
            }
            else if (cmd.type === CommandType.STAY) {
                pushSnapshot(`Stayed`, robot.id, cmd.type);
            }
            if (robot.coins >= COINS_TO_WIN) {
                gameStatus = 'completed';
                break;
            }
        }
    }
    // 4. End of Turn Rules
    if (gameStatus !== 'completed') {
        applyEndOfTurnRules(robots, { walls, hazards, turnCount: game.currentTurn, coins: currentCoins, isTest }, pushSnapshot);
    }
    return {
        updatedRobots: robots.map((r) => {
            const { dbId, userId, ...cleanRobot } = r;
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
export async function processTurnExecution(db, gameId, turnNumber, allPlayers, submittedMoves) {
    const latestGame = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];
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
    const atomicUpdate = await db.update(schema.games)
        .set({
        status: gameStatus,
        currentTurn: latestGame.currentTurn + 1,
        lastTurnAt: new Date(),
        updatedAt: new Date(),
        settings: JSON.stringify(settings),
        executionLog: JSON.stringify(executionLog)
    })
        .where(and(eq(schema.games.gameId, gameId), eq(schema.games.currentTurn, turnNumber)))
        .returning({ updatedId: schema.games.gameId });
    if (atomicUpdate.length === 0) {
        console.log(`[PROCESS TURN ${gameId}] Race condition detected: Turn ${turnNumber} already incremented.`);
        return false;
    }
    for (const update of updatedRobots) {
        await db.update(schema.gamePlayers)
            .set({ robotState: JSON.stringify(update.robotState) })
            .where(eq(schema.gamePlayers.id, update.dbId));
    }
    const orderedMoves = executionOrder.map((m) => {
        const p = allPlayers.find(ap => ap.id === m.playerId);
        const robotState = p ? JSON.parse(p.robotState) : {};
        return {
            playerId: m.playerId.toString(),
            name: robotState.name || "Unknown",
            moves: JSON.parse(m.moves),
            lockedAt: m.lockedAt
        };
    });
    await db.insert(schema.turnResults).values({
        gameId: gameId,
        turnNumber: turnNumber,
        executionLog: JSON.stringify(executionLog),
        movesData: JSON.stringify(orderedMoves)
    });
    console.log(`[PROCESS TURN ${gameId}] Turn ${turnNumber} complete. Final Status: ${gameStatus}`);
    return true;
}
