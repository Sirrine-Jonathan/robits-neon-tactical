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
exports.handler = void 0;
const webhookDispatch_1 = require("./utils/webhookDispatch");
const schema = __importStar(require("../../db/schema"));
const drizzle_orm_1 = require("drizzle-orm");
const auth_1 = require("./utils/auth");
const apiTokens_1 = require("./utils/apiTokens");
const gameEngine_1 = require("./gameEngine");
const geminiService_1 = require("../../services/geminiService");
const types_1 = require("../../src/types");
const db_1 = require("./utils/db");
const entitlement_1 = require("./utils/entitlement");
const rateLimit_1 = require("./utils/rateLimit");
const turnDeadline_1 = require("./utils/turnDeadline");
const specials_1 = require("../../src/game/specials");
const PLAYER_MAX_COMMANDS = 7;
const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Missing token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const token = authHeader.split(" ")[1];
    let userId;
    try {
        const decoded = await (0, auth_1.verifyNeonToken)(token);
        userId = decoded.userId;
        (0, apiTokens_1.assertTokenScope)(decoded, "submit-moves", event.httpMethod || "GET");
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const rl = (0, rateLimit_1.apiRateLimit)(event, "submit-moves", 20, userId);
    if (rl.response)
        return rl.response;
    try {
        const db = (0, db_1.getDbClient)();
        const { gameId, turnNumber, moves } = JSON.parse(event.body || "{}");
        if (!gameId || turnNumber === undefined || !Array.isArray(moves)) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Game ID, turn number, and moves array are required." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const gamePlayer = (await db.select().from(schema.gamePlayers).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId), (0, drizzle_orm_1.eq)(schema.gamePlayers.userId, userId))).limit(1))[0];
        if (!gamePlayer) {
            return {
                statusCode: 403,
                body: JSON.stringify({ message: "Forbidden. You are not a player in this game." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const game = (await db.select().from(schema.games).where((0, drizzle_orm_1.eq)(schema.games.gameId, gameId)).limit(1))[0];
        if (game && !game.isSingleplayer) {
            const locked = await (0, entitlement_1.lockedResponseIfLocked)(db, userId);
            if (locked)
                return locked;
        }
        if (!game) {
            return { statusCode: 400, body: JSON.stringify({ message: "Game does not exist." }) };
        }
        if (game.status !== 'active') {
            const settings = JSON.parse(game.settings || "{}");
            const message = settings.rematchOf && !(settings.rematchOptIns || []).includes(userId)
                ? "Opt in to the rematch before locking a program. The board opens once the rematch starts."
                : "The battle has not started yet. Programs can be locked once it starts.";
            return { statusCode: 409, body: JSON.stringify({ message }) };
        }
        if (game.currentTurn !== turnNumber) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: `Moves can only be submitted for turn ${game.currentTurn}.` }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const isTimeout = (0, turnDeadline_1.isPastTurnDeadline)(game);
        const existingMoves = await db.select().from(schema.gameMoves).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gameMoves.gameId, gameId), (0, drizzle_orm_1.eq)(schema.gameMoves.playerId, gamePlayer.id), (0, drizzle_orm_1.eq)(schema.gameMoves.turnNumber, turnNumber)));
        if (!isTimeout) {
            const settings = JSON.parse(game.settings || "{}");
            const specialMoves = (0, specials_1.normalizeSpecialMoves)(settings.specialMoves);
            const allowedTypes = new Set([
                types_1.CommandType.MOVE_FORWARD, types_1.CommandType.TURN_LEFT,
                types_1.CommandType.TURN_RIGHT, types_1.CommandType.STAY, ...specialMoves,
            ]);
            const myRobot = (() => { try {
                return JSON.parse(gamePlayer.robotState);
            }
            catch {
                return {};
            } })();
            const limit = (0, specials_1.commandLimitFor)(myRobot, PLAYER_MAX_COMMANDS);
            if (moves.length > limit) {
                return { statusCode: 400, body: JSON.stringify({ message: limit < PLAYER_MAX_COMMANDS ? `Blast drain: only ${limit} command slots this turn.` : `Max ${PLAYER_MAX_COMMANDS} commands.` }) };
            }
            if (moves.some((m) => !m || !allowedTypes.has(m.type))) {
                return { statusCode: 400, body: JSON.stringify({ message: `Moves must use this game's actions. Specials in this game: ${specialMoves.join(", ")}.` }) };
            }
            if (existingMoves.length > 0) {
                return { statusCode: 409, body: JSON.stringify({ message: "Moves already locked for this turn." }) };
            }
            else {
                await db.insert(schema.gameMoves).values({
                    gameId, playerId: gamePlayer.id, turnNumber,
                    moves: JSON.stringify(moves), lockedAt: new Date(),
                });
            }
        }
        const allPlayers = await db.select().from(schema.gamePlayers).where((0, drizzle_orm_1.eq)(schema.gamePlayers.gameId, gameId));
        // --- SINGLEPLAYER AI LOGIC ---
        if (game.isSingleplayer) {
            const bots = allPlayers.filter(p => p.userId === null);
            const gameSettings = JSON.parse(game.settings);
            // Construct a pseudo-battle state for the AI service
            const robots = allPlayers.map(p => ({
                ...JSON.parse(p.robotState),
                id: p.id.toString()
            }));
            for (const bot of bots) {
                // Only generate moves if they don't already exist for this turn (to prevent duplicates on retry)
                const botMoves = await db.select().from(schema.gameMoves).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gameMoves.playerId, bot.id), (0, drizzle_orm_1.eq)(schema.gameMoves.turnNumber, turnNumber)));
                if (botMoves.length === 0) {
                    const res = await (0, geminiService_1.getEnemyMove)({
                        gridSize: gameSettings.gridSize,
                        playerRobot: robots.find(r => r.id === gamePlayer.id.toString()),
                        enemies: robots, // Include all robots so bot can find itself
                        walls: gameSettings.walls,
                        coins: gameSettings.coins,
                        hazards: gameSettings.hazards,
                        turnCount: game.currentTurn,
                        coinsToWin: gameSettings.coinsToWin || 10,
                        phase: 'PROGRAMMING',
                        turn: types_1.Team.PLAYER,
                        isThinking: false,
                        isTest: gameSettings.isTest,
                        specialMoves: (0, specials_1.normalizeSpecialMoves)(gameSettings.specialMoves)
                    }, bot.id.toString());
                    await db.insert(schema.gameMoves).values({
                        gameId,
                        playerId: bot.id,
                        turnNumber,
                        moves: JSON.stringify(res.commands.map(c => ({ id: Math.random().toString(36), type: c }))),
                        lockedAt: new Date()
                    });
                }
            }
        }
        // ------------------------------
        const submittedMoves = await db.select().from(schema.gameMoves).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(schema.gameMoves.gameId, gameId), (0, drizzle_orm_1.eq)(schema.gameMoves.turnNumber, turnNumber)));
        console.log(`[LOCK ${gameId} T${turnNumber}] Slot ${gamePlayer.team} submitted. Total: ${submittedMoves.length}/${allPlayers.length}`);
        let turnExecuted = false;
        if (submittedMoves.length === allPlayers.length || isTimeout) {
            console.log(`[LOCK ${gameId} T${turnNumber}] All slots locked. Processing...`);
            turnExecuted = await (0, gameEngine_1.processTurnExecution)(db, gameId, turnNumber, allPlayers, submittedMoves);
            if (turnExecuted) {
                const notificationValues = allPlayers
                    .filter(p => p.userId !== null && p.userId !== userId)
                    .map(p => ({
                    userId: p.userId,
                    type: "turn_execution",
                    title: "Turn Executed",
                    message: `Turn ${turnNumber} for Game #${gameId} has been executed. View the results now.`,
                    payload: JSON.stringify({ gameId, turnNumber }),
                }));
                if (notificationValues.length > 0) {
                    await db.insert(schema.notifications).values(notificationValues);
                    await (0, webhookDispatch_1.dispatchForNotifications)(db, notificationValues);
                }
            }
        }
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: isTimeout
                    ? "The turn deadline passed before your program locked in, so your robit auto-STAYed this turn."
                    : "Request processed successfully.",
                gameId,
                turnNumber,
                turnExecuted,
                deadlinePassed: isTimeout,
            }),
            headers: { "Content-Type": "application/json", ...rl.headers },
        };
    }
    catch (error) {
        console.error("Submit moves error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({ message: "Internal Server Error", error: error.message }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
exports.handler = handler;
