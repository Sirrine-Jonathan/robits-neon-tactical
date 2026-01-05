import { CommandType, } from "../../types";
import { DIRECTIONS, isSamePos, GRID_SIZE, COINS_TO_WIN } from "../../constants";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
/**
 * Helper to check if a tile is occupied by any robot.
 */
function isOccupiedByAny(pos, robots) {
    return robots.some(r => isSamePos(r.position, pos));
}
/**
 * Helper to handle robot movement including instant hazards (Conveyor, Slick, Warp).
 */
function handleEngineMove(robot, targetPos, currentCoins, hazards, walls, allRobots) {
    let currentPos = { ...robot.position };
    let nextPos = { ...targetPos };
    // 1. Initial Collision & Wall Check
    const isWall = walls.some(w => isSamePos(w, nextPos));
    const isOccupied = allRobots.some(r => r.id !== robot.id && isSamePos(r.position, nextPos));
    const inBounds = nextPos.x >= 0 && nextPos.x < GRID_SIZE && nextPos.y >= 0 && nextPos.y < GRID_SIZE;
    if (!inBounds || isWall || isOccupied) {
        return { pos: currentPos, collected: 0, coins: currentCoins };
    }
    currentPos = nextPos;
    // 2. Instant Hazards (Conveyor, Slick, Warp)
    let loopCount = 0;
    while (loopCount < GRID_SIZE * 2) {
        const hazard = hazards.find(h => isSamePos(h.pos, currentPos));
        let slideDir;
        if (hazard?.type === "CONVEYOR" || hazard?.type === "EXPRESS_CONVEYOR") {
            const isExpress = hazard.type === "EXPRESS_CONVEYOR";
            const maxMoves = isExpress ? 2 : 1;
            for (let moveCount = 0; moveCount < maxMoves; moveCount++) {
                const cDelta = DIRECTIONS[hazard.dir];
                const cTarget = { x: currentPos.x + cDelta.dx, y: currentPos.y + cDelta.dy };
                const cIsWall = walls.some(w => isSamePos(w, cTarget));
                const cIsOccupied = allRobots.some(r => r.id !== robot.id && isSamePos(r.position, cTarget));
                const cInBounds = cTarget.x >= 0 && cTarget.x < GRID_SIZE && cTarget.y >= 0 && cTarget.y < GRID_SIZE;
                if (cInBounds && !cIsWall && !cIsOccupied) {
                    currentPos = cTarget;
                }
                else
                    break;
            }
        }
        else if (hazard?.type === "SLICK") {
            slideDir = robot.facing;
            const delta = DIRECTIONS[slideDir];
            const slidePos = { x: currentPos.x + delta.dx, y: currentPos.y + delta.dy };
            const slideIsWall = walls.some(w => isSamePos(w, slidePos));
            const slideIsOccupied = allRobots.some(r => r.id !== robot.id && isSamePos(r.position, slidePos));
            const slideInBounds = slidePos.x >= 0 && slidePos.x < GRID_SIZE && slidePos.y >= 0 && slidePos.y < GRID_SIZE;
            if (slideInBounds && !slideIsWall && !slideIsOccupied) {
                currentPos = slidePos;
            }
            else
                break;
        }
        else if (hazard?.type === "WARP") {
            const availableWarps = hazards.filter(h => h.type === "WARP" &&
                !isSamePos(h.pos, currentPos) &&
                !isOccupiedByAny(h.pos, allRobots));
            if (availableWarps.length > 0) {
                const randomWarp = availableWarps[Math.floor(Math.random() * availableWarps.length)];
                currentPos = { ...randomWarp.pos };
                loopCount = 0; // Evaluate new position for other hazards
            }
            else
                break;
        }
        else
            break;
        loopCount++;
    }
    // 3. Coin Collection
    const coinIdx = currentCoins.findIndex(c => isSamePos(c, currentPos));
    let collected = 0;
    if (coinIdx !== -1) {
        collected = 1;
        currentCoins.splice(coinIdx, 1);
    }
    // 4. Instant Shock
    const shock = hazards.find(h => isSamePos(h.pos, currentPos) && h.type === "SHOCK");
    if (shock)
        robot.skipCommandFlag = true;
    return { pos: currentPos, collected, coins: currentCoins };
}
/**
 * Executes a full turn for a multiplayer game.
 */
export async function executeMultiplayerTurn(game, players, moves) {
    const gameSettings = JSON.parse(game.settings);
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
            if (robot.skipCommandFlag) {
                robot.skipCommandFlag = false;
                pushSnapshot(`Skipped`, robot.id, "SKIP");
                continue;
            }
            if (cmd.type === CommandType.TURN_LEFT) {
                robot.facing = (robot.facing + 3) % 4;
            }
            else if (cmd.type === CommandType.TURN_RIGHT) {
                robot.facing = (robot.facing + 1) % 4;
            }
            else if (cmd.type === CommandType.MOVE_FORWARD) {
                const delta = DIRECTIONS[robot.facing];
                const res = handleEngineMove(robot, { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy }, currentCoins, hazards, walls, robots);
                robot.position = res.pos;
                robot.coins += res.collected;
                currentCoins = res.coins;
            }
            pushSnapshot(`Executed ${cmd.type}`, robot.id, cmd.type);
            if (robot.coins >= COINS_TO_WIN) {
                gameStatus = 'completed';
                break;
            }
        }
    }
    // 4. End of Turn Hazards (Pusher, Rotator, Scrambler, Magnet)
    if (gameStatus !== 'completed') {
        // Phase 1: Magnet Pulls (Global)
        const magnets = hazards.filter((h) => h.type === "MAGNET");
        magnets.forEach((magnet) => {
            robots.forEach(robot => {
                const dx = magnet.pos.x - robot.position.x;
                const dy = magnet.pos.y - robot.position.y;
                if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && (dx !== 0 || dy !== 0)) {
                    // Try to move towards magnet
                    if (!isOccupiedByAny(magnet.pos, robots) && !walls.some((w) => isSamePos(w, magnet.pos))) {
                        robot.position = { ...magnet.pos };
                    }
                }
            });
        });
        // Phase 2: Positional End-of-Turn Hazards
        for (const robot of robots) {
            const h = hazards.find((h) => isSamePos(h.pos, robot.position));
            if (h) {
                let affected = false;
                if (h.type === "ROTATOR_CW" || (h.type === "ROTATOR" && h.clockwise)) {
                    robot.facing = (robot.facing + 1) % 4;
                    affected = true;
                }
                else if (h.type === "ROTATOR_CCW" || (h.type === "ROTATOR" && h.clockwise === false)) {
                    robot.facing = (robot.facing + 3) % 4;
                    affected = true;
                }
                else if (h.type === "SCRAMBLER") {
                    robot.facing = Math.floor(Math.random() * 4);
                    affected = true;
                }
                else if (h.type === "PUSHER") {
                    const delta = DIRECTIONS[h.dir];
                    const pushPos = { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy };
                    if (pushPos.x >= 0 && pushPos.x < GRID_SIZE && pushPos.y >= 0 && pushPos.y < GRID_SIZE &&
                        !walls.some((w) => isSamePos(w, pushPos)) && !isOccupiedByAny(pushPos, robots)) {
                        robot.position = pushPos;
                        affected = true;
                    }
                }
                if (affected) {
                    pushSnapshot(`Environment: ${h.type}`, robot.id, h.type);
                    if (robot.coins >= COINS_TO_WIN) {
                        gameStatus = 'completed';
                        break;
                    }
                }
            }
        }
    }
    // 5. Spawn Coins
    if (gameStatus !== 'completed') {
        const nextTurn = game.currentTurn + 1;
        let coinsSpawned = false;
        hazards.forEach((h) => {
            if (h.type === "COIN_SPAWNER" && h.interval) {
                if (nextTurn % h.interval === 0) {
                    if (!currentCoins.some((c) => isSamePos(c, h.pos))) {
                        currentCoins.push({ ...h.pos });
                        coinsSpawned = true;
                    }
                }
            }
        });
        if (coinsSpawned)
            pushSnapshot("Spawned Coins");
    }
    return {
        updatedRobots: robots.map((r) => {
            const { dbId, userId, ...cleanRobot } = r;
            return { dbId, robotState: cleanRobot };
        }),
        updatedCoins: currentCoins,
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
    const { updatedRobots, updatedCoins, executionLog, executionOrder, gameStatus } = await executeMultiplayerTurn(latestGame, allPlayers, submittedMoves);
    const settings = JSON.parse(latestGame.settings);
    settings.coins = updatedCoins;
    const atomicUpdate = await db.update(schema.games)
        .set({
        status: gameStatus,
        currentTurn: latestGame.currentTurn + 1,
        lastTurnAt: new Date(),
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
