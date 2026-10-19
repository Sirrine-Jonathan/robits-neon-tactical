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
    const currentCoins = [...(gameSettings.coins || [])];
    const hazards = gameSettings.hazards || [];
    const walls = gameSettings.walls || [];
    const coinsToWin = gameSettings.coinsToWin || 10;
    const gridSize = gameSettings.gridSize || utils_1.GRID_SIZE;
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
    const robots = orderedPlayers.map((p) => {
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
    const allMoves = {};
    for (const m of moves) {
        allMoves[m.playerId.toString()] = JSON.parse(m.moves);
    }
    // 5. Construct BattleState
    const battleState = {
        gridSize,
        coinsToWin,
        turnSequencing: gameSettings.turnSequencing || "SEQUENTIAL",
        turn: types_1.Team.PLAYER,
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
    const { finalState, snapshots } = (0, rules_1.executeTurn)(battleState, allMoves, isTest, gameSettings.turnSequencing || "SEQUENTIAL");
    const allUpdatedRobots = [finalState.playerRobot, ...finalState.enemies];
    const winner = allUpdatedRobots.find((r) => r.coins >= coinsToWin);
    const gameStatus = winner ? 'completed' : 'active';
    const getFrameGameStatus = (frameRobots) => frameRobots.some((robot) => robot.coins >= coinsToWin) ? 'completed' : 'active';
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
                    role: r.role || p?.team,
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
                    role: r.role || p?.team,
                };
            }),
        })),
    ];
    return {
        updatedRobots: players.map((p) => {
            const robot = allUpdatedRobots.find((r) => r.id === p.id.toString());
            if (robot) {
                const { dbId, userId, role, ...cleanRobot } = robot;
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
