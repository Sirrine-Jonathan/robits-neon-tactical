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
const specials_1 = require("../../src/game/specials");
const push_1 = require("./utils/push");
const presence_1 = require("./utils/presence");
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
            role: p.team,
            team: rs.team || types_1.Team.PLAYER,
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
    const allMoves = {};
    for (const m of moves) {
        allMoves[m.playerId.toString()] = JSON.parse(m.moves);
    }
    // 5. Construct BattleState
    const battleState = {
        gridSize,
        coinsToWin,
        turnSequencing: "INTERLEAVED",
        specialMoves: (0, specials_1.normalizeSpecialMoves)(gameSettings.specialMoves),
        bullets: gameSettings.bullets || [],
        mines: gameSettings.mines || [],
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
    const { finalState, snapshots } = (0, rules_1.executeTurn)(battleState, allMoves, isTest, "INTERLEAVED");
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
                const { dbId, userId, ...cleanRobot } = robot;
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
async function processTurnExecution(db, gameId, turnNumber, allPlayers, submittedMoves) {
    const latestGame = (await db.select().from(schema.games).where((0, drizzle_orm_1.eq)(schema.games.gameId, gameId)).limit(1))[0];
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
    const orderedMoves = executionOrder.map((m) => {
        const updated = updatedRobots.find((u) => u.dbId === m.playerId);
        const p = allPlayers.find(ap => ap.id === m.playerId);
        const robotState = p ? JSON.parse(p.robotState) : {};
        return {
            playerId: m.playerId.toString(),
            name: updated?.robotState?.name || (robotState.name ? robotState.name : `Robot ${m.playerId}`),
            moves: JSON.parse(m.moves),
            lockedAt: m.lockedAt
        };
    });
    const movesDataJson = JSON.stringify(orderedMoves);
    // True only while the game row carries this execution's claim.
    const claimLanded = () => db.select({ one: (0, drizzle_orm_1.sql) `1` }).from(schema.games).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.games.gameId, gameId), (0, drizzle_orm_1.eq)(schema.games.currentTurn, turnNumber + 1), (0, drizzle_orm_1.eq)(schema.games.executionLog, executionLogJson)));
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
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.games.gameId, gameId), (0, drizzle_orm_1.eq)(schema.games.currentTurn, turnNumber)))
            .returning({ updatedId: schema.games.gameId }),
        ...updatedRobots.map((update) => db.update(schema.gamePlayers)
            .set({ robotState: JSON.stringify(update.robotState) })
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gamePlayers.id, update.dbId), (0, drizzle_orm_1.exists)(claimLanded())))),
        db.execute((0, drizzle_orm_1.sql) `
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
    const humanIds = await (0, presence_1.withoutPresentViewers)(db, gameId, allPlayers.filter((p) => p.userId).map((p) => p.userId));
    const gameLabel = latestGame.name || `Game #${gameId}`;
    const gameUrl = `/game/${latestGame.publicId || gameId}`;
    if (gameStatus === "completed") {
        await (0, push_1.sendPushToUsers)(db, humanIds, "game_end", {
            title: "Mission complete",
            body: `${gameLabel} has ended. See the final standings and playback.`,
            url: gameUrl,
            tag: `game-end-${gameId}`,
        });
    }
    else {
        await (0, push_1.sendPushToUsers)(db, humanIds, "turn_ready", {
            title: "Turn ready",
            body: `Everyone locked in for ${gameLabel}. Turn ${turnNumber + 1} is ready to program.`,
            url: gameUrl,
            tag: `turn-ready-${gameId}-${turnNumber + 1}`,
        });
    }
    return true;
}
