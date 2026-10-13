"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.executeMultiplayerTurn = executeMultiplayerTurn;
exports.processTurnExecution = processTurnExecution;
const types_1 = require("../../src/types");
const utils_1 = require("../../src/game/utils");
const schema = __importStar(require("../../db/schema"));
const drizzle_orm_1 = require("drizzle-orm");
const rules_1 = require("../../src/game/rules");
/**
 * Executes a full turn for a multiplayer game using shared rules.
 */
async function executeMultiplayerTurn(game, players, moves) {
    const gameSettings = JSON.parse(game.settings);
    const isTest = gameSettings.isTest || false;
    let currentCoins = [...(gameSettings.coins || [])];
    const hazards = gameSettings.hazards || [];
    const walls = gameSettings.walls || [];
    const coinsToWin = gameSettings.coinsToWin || 10;
    const gridSize = gameSettings.gridSize || utils_1.GRID_SIZE;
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
    const pushSnapshot = (reason, activePlayerId, commandType, commandIndex, phase) => {
        const winner = robots.find(r => r.coins >= coinsToWin);
        if (winner)
            gameStatus = 'completed';
        executionLog.push({
            reason,
            phase: phase || (reason === "INITIAL" ? undefined : "ROBOT_COMMANDS"),
            activePlayerId,
            commandType,
            commandIndex,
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
    // Update spawners at START of execution
    (0, rules_1.updateSpawners)({ hazards, robots, coins: currentCoins, turnCount: game.currentTurn, gridSize }, (reason, activeId, type, phase) => pushSnapshot(reason, activeId, type, undefined, phase));
    const executePlayerCommand = (moveData, cmdIdx) => {
        const robot = robots.find((r) => r.dbId === moveData.playerId);
        if (!robot)
            return;
        const playerMoves = JSON.parse(moveData.moves);
        const cmd = playerMoves[cmdIdx];
        if (!cmd)
            return;
        if (robot.skipCommandFlag) {
            robot.skipCommandFlag = false;
            pushSnapshot("Skipped", robot.id, "SKIP", cmdIdx);
        }
        else if (cmd.type === types_1.CommandType.TURN_LEFT) {
            robot.facing = (robot.facing + 3) % 4;
            pushSnapshot(`Turned Left`, robot.id, cmd.type, cmdIdx);
        }
        else if (cmd.type === types_1.CommandType.TURN_RIGHT) {
            robot.facing = (robot.facing + 1) % 4;
            pushSnapshot(`Turned Right`, robot.id, cmd.type, cmdIdx);
        }
        else if (cmd.type === types_1.CommandType.MOVE_FORWARD) {
            const delta = utils_1.DIRECTIONS[robot.facing];
            (0, rules_1.processRobotMove)(robot, { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy }, {
                walls, hazards, allRobots: robots, coins: currentCoins, isTest, turnCount: game.currentTurn, gridSize
            }, (reason, activeId, type, phase) => pushSnapshot(reason, activeId, type, cmdIdx, phase || "ON_MOVE"));
        }
        else if (cmd.type === types_1.CommandType.STAY) {
            pushSnapshot(`Stayed`, robot.id, cmd.type, cmdIdx);
        }
        if (robot.coins >= coinsToWin)
            gameStatus = 'completed';
    };
    const resolvePlayerMagnets = (phase) => (0, rules_1.resolveMagnets)({ walls, hazards, allRobots: robots, coins: currentCoins, isTest, turnCount: game.currentTurn, gridSize }, (reason, activeId, type, eventPhase) => pushSnapshot(reason, activeId, type, undefined, eventPhase || phase), phase);
    // 3. Execute commands in the selected turn order
    if (gameSettings.turnSequencing === "INTERLEAVED") {
        const movesByPlayer = executionOrder.map((moveData) => ({
            moveData,
            moves: JSON.parse(moveData.moves)
        }));
        const maxCommands = Math.max(0, ...movesByPlayer.map(({ moves }) => moves.length));
        for (let cmdIdx = 0; cmdIdx < maxCommands && gameStatus !== 'completed'; cmdIdx++) {
            for (const { moveData, moves } of movesByPlayer) {
                if (gameStatus === 'completed')
                    break;
                if (!moves[cmdIdx])
                    continue;
                executePlayerCommand(moveData, cmdIdx);
                resolvePlayerMagnets("AFTER_ROBOT_COMMAND");
            }
        }
    }
    else {
        for (const moveData of executionOrder) {
            if (gameStatus === 'completed')
                break;
            const playerMoves = JSON.parse(moveData.moves);
            for (let cmdIdx = 0; cmdIdx < playerMoves.length; cmdIdx++) {
                executePlayerCommand(moveData, cmdIdx);
                if (gameStatus === 'completed')
                    break;
            }
            // Check magnets after each player's full sequence
            resolvePlayerMagnets("AFTER_ROBOT_SEQUENCE");
        }
    }
    // 4. End of Turn Rules
    if (gameStatus !== 'completed') {
        (0, rules_1.applyEndOfTurnRules)(robots, { walls, hazards, turnCount: game.currentTurn, coins: currentCoins, isTest, gridSize }, (reason, activeId, type, phase) => pushSnapshot(reason, activeId, type, undefined, phase || "GLOBAL_TURN_END"));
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
async function processTurnExecution(db, gameId, turnNumber, allPlayers, submittedMoves) {
    return await db.transaction(async (tx) => {
        const latestGame = (await tx.select().from(schema.games).where((0, drizzle_orm_1.eq)(schema.games.gameId, gameId)).limit(1))[0];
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
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.games.gameId, gameId), (0, drizzle_orm_1.eq)(schema.games.currentTurn, turnNumber)))
            .returning({ updatedId: schema.games.gameId });
        if (atomicUpdate.length === 0) {
            console.log(`[PROCESS TURN ${gameId}] Race condition detected: Turn ${turnNumber} already incremented.`);
            return false;
        }
        for (const update of updatedRobots) {
            await tx.update(schema.gamePlayers)
                .set({ robotState: JSON.stringify(update.robotState) })
                .where((0, drizzle_orm_1.eq)(schema.gamePlayers.id, update.dbId));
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
