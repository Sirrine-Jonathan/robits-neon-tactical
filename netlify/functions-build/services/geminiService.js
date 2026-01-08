"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getEnemyMove = getEnemyMove;
const types_1 = require("../types");
const constants_1 = require("../constants");
const COMMANDS = [
    types_1.CommandType.MOVE_FORWARD,
    types_1.CommandType.TURN_LEFT,
    types_1.CommandType.TURN_RIGHT,
    types_1.CommandType.STAY,
];
/**
 * A local AI that calculates the best sequence for a specific robot based on BOT_MAX_COMMANDS.
 */
async function getEnemyMove(state, robotId) {
    // Find the specific robot we are calculating for
    const robot = state.enemies.find((e) => e.id === robotId);
    if (!robot)
        return { commands: Array(constants_1.BOT_MAX_COMMANDS).fill(types_1.CommandType.MOVE_FORWARD) };
    // DETERMINISTIC AI FOR TESTS: Just stay put.
    if (state.isTest) {
        return { commands: Array(constants_1.BOT_MAX_COMMANDS).fill(types_1.CommandType.STAY) };
    }
    // Artificial delay for "thinking" feel
    await new Promise((resolve) => setTimeout(resolve, 300));
    const initialPos = { ...robot.position };
    const initialFacing = robot.facing;
    const boardCoins = state.coins;
    const walls = state.walls;
    const gridSize = state.gridSize;
    let bestPath = null;
    const sequences = [];
    const generate = (current) => {
        if (current.length === constants_1.BOT_MAX_COMMANDS) {
            sequences.push([...current]);
            return;
        }
        for (const cmd of COMMANDS) {
            current.push(cmd);
            generate(current);
            current.pop();
        }
    };
    generate([]);
    for (const seq of sequences) {
        let simPos = { ...initialPos };
        let simFacing = initialFacing;
        let coinsCollected = 0;
        const coinsLeft = [...boardCoins];
        for (const cmd of seq) {
            if (cmd === types_1.CommandType.TURN_LEFT) {
                simFacing = (simFacing + 3) % 4;
            }
            else if (cmd === types_1.CommandType.TURN_RIGHT) {
                simFacing = (simFacing + 1) % 4;
            }
            else if (cmd === types_1.CommandType.STAY) {
                // Do nothing
            }
            else if (cmd === types_1.CommandType.MOVE_FORWARD) {
                const delta = constants_1.DIRECTIONS[simFacing];
                const nextPos = { x: simPos.x + delta.dx, y: simPos.y + delta.dy };
                const isWall = walls.some((w) => (0, constants_1.isSamePos)(w, nextPos));
                const inBounds = nextPos.x >= 0 &&
                    nextPos.x < gridSize &&
                    nextPos.y >= 0 &&
                    nextPos.y < gridSize;
                if (inBounds && !isWall) {
                    simPos = nextPos;
                    const coinIdx = coinsLeft.findIndex((c) => (0, constants_1.isSamePos)(c, simPos));
                    if (coinIdx !== -1) {
                        coinsCollected++;
                        coinsLeft.splice(coinIdx, 1);
                    }
                }
            }
        }
        let minDist = 100;
        if (coinsLeft.length > 0) {
            for (const coin of coinsLeft) {
                const d = Math.abs(simPos.x - coin.x) + Math.abs(simPos.y - coin.y);
                if (d < minDist)
                    minDist = d;
            }
        }
        else {
            minDist = 0;
        }
        const stayPenalty = seq.filter((c) => c === types_1.CommandType.STAY).length * 5;
        const score = coinsCollected * 1000 - minDist - stayPenalty;
        if (!bestPath || score > bestPath.score) {
            bestPath = { commands: seq, score };
        }
    }
    return {
        commands: bestPath?.commands ||
            Array(constants_1.BOT_MAX_COMMANDS).fill(types_1.CommandType.MOVE_FORWARD),
    };
}
