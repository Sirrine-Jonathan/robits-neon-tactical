import { CommandType, } from "../../types";
import { DIRECTIONS, isSamePos, GRID_SIZE } from "../../constants";
/**
 * Executes a full turn for a multiplayer game.
 */
export async function executeMultiplayerTurn(game, players, moves) {
    const gameSettings = JSON.parse(game.settings);
    let currentCoins = gameSettings.coins || [];
    const hazards = gameSettings.hazards || [];
    const walls = gameSettings.walls || [];
    // 1. Prepare Robot States
    let robots = players.map((p) => {
        const rs = JSON.parse(p.robotState);
        return {
            ...rs,
            dbId: p.id,
            userId: p.userId,
            moves: JSON.parse(moves.find((m) => m.playerId === p.id)?.moves || "[]"),
        };
    });
    // 2. Sort execution order based on move locking time
    const executionOrder = moves
        .filter((m) => m.lockedAt) // Ensure they have a lock time
        .sort((a, b) => new Date(a.lockedAt).getTime() - new Date(b.lockedAt).getTime());
    // Players who timed out (no move record) should still be in the 'robots' list
    // but won't be in the executionOrder list.
    const executionLog = [];
    // Helper to push a snapshot to the log
    const pushSnapshot = (reason) => {
        executionLog.push({
            reason,
            robots: robots.map((r) => ({
                id: r.id,
                position: { ...r.position },
                facing: r.facing,
                coins: r.coins,
                skipCommandFlag: r.skipCommandFlag,
            })),
            coins: [...currentCoins],
        });
    };
    // Initial State
    pushSnapshot("INITIAL");
    // 3. Execution Logic
    // One player's moves at a time
    for (const moveData of executionOrder) {
        const robot = robots.find((r) => r.dbId === moveData.playerId);
        if (!robot)
            continue;
        const playerMoves = JSON.parse(moveData.moves);
        for (const cmd of playerMoves) {
            if (robot.skipCommandFlag) {
                robot.skipCommandFlag = false;
                pushSnapshot(`${robot.name} skipped command`);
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
                const targetPos = {
                    x: robot.position.x + delta.dx,
                    y: robot.position.y + delta.dy,
                };
                const isWall = walls.some((w) => isSamePos(w, targetPos));
                const inBounds = targetPos.x >= 0 &&
                    targetPos.x < GRID_SIZE &&
                    targetPos.y >= 0 &&
                    targetPos.y < GRID_SIZE;
                const isOccupied = robots.some((r) => r.id !== robot.id && isSamePos(r.position, targetPos));
                if (inBounds && !isWall && !isOccupied) {
                    robot.position = targetPos;
                    const h = hazards.find((h) => isSamePos(h.pos, robot.position));
                    if (h?.type === "CONVEYOR" || h?.type === "EXPRESS_CONVEYOR") {
                        const cDelta = DIRECTIONS[h.dir];
                        const cTarget = {
                            x: robot.position.x + cDelta.dx,
                            y: robot.position.y + cDelta.dy,
                        };
                        if (cTarget.x >= 0 &&
                            cTarget.x < GRID_SIZE &&
                            cTarget.y >= 0 &&
                            cTarget.y < GRID_SIZE &&
                            !walls.some((w) => isSamePos(w, cTarget)) &&
                            !robots.some((r) => r.id !== robot.id && isSamePos(r.position, cTarget))) {
                            robot.position = cTarget;
                        }
                    }
                }
            }
            const coinIdx = currentCoins.findIndex((c) => isSamePos(c, robot.position));
            if (coinIdx !== -1) {
                robot.coins += 1;
                currentCoins.splice(coinIdx, 1);
            }
            pushSnapshot(`${robot.name} performed ${cmd.type}`);
        }
    }
    // 4. End of Turn Hazards
    for (const robot of robots) {
        const h = hazards.find((h) => isSamePos(h.pos, robot.position));
        if (h) {
            let affected = false;
            if (h.type === "ROTATOR_CW" || (h.type === "ROTATOR" && h.clockwise)) {
                robot.facing = (robot.facing + 1) % 4;
                affected = true;
            }
            else if (h.type === "ROTATOR_CCW" ||
                (h.type === "ROTATOR" && !h.clockwise)) {
                robot.facing = (robot.facing + 3) % 4;
                affected = true;
            }
            else if (h.type === "SHOCK") {
                robot.skipCommandFlag = true;
                affected = true;
            }
            if (affected)
                pushSnapshot(`${robot.name} affected by ${h.type}`);
        }
    }
    // 5. Spawn Coins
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
        pushSnapshot("Coins spawned");
    return {
        updatedRobots: robots.map((r) => {
            const { dbId, moves, ...cleanRobot } = r;
            return { dbId, robotState: cleanRobot };
        }),
        updatedCoins: currentCoins,
        executionLog,
    };
}
