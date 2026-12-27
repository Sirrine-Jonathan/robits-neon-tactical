import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import {
    generateBoardElements,
    getBotStartPositions,
    getFacingTowardCenter,
    getArenaStartPositions,
} from "../../src/game/boardGenerator";
import { BOT_CONFIGS, COINS_TO_WIN, GRID_SIZE } from "../../src/game/utils";
import { RobotState, Team } from "../../src/types";
import { generateGameName } from "./utils/nameGenerator";
import { getDbClient } from "./utils/db";
import { normalizeSpecialMoves } from "../../src/game/specials";
import { dealHand, normalizeCardHandSize, normalizeEnabledCards, resolveEnabledCards } from "../../src/game/cards";
import { GAME_DEFAULTS, MAX_COINS_TO_WIN } from "../../src/game/defaults";
import {
    ensureGameEnvironmentColumn,
    resolveGameEnvironment,
} from "./utils/gameEnvironment";

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  const authHeader = event.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { statusCode: 401, body: "Unauthorized" };
  }

  const token = authHeader.split(" ")[1];
  let userId: string;
  let username: string;

  try {
    const decoded = await verifyNeonToken(token);
    userId = decoded.userId;
    username = decoded.name || decoded.email?.split('@')[0] || "Unknown";
  } catch (error) {
    return { statusCode: 401, body: "Invalid token" };
  }

  try {
    const db = getDbClient();
    await ensureGameEnvironmentColumn(db);
    // Arcade saves are per-environment too: resuming a dev save
    // under production mechanics (or the reverse) is the same
    // mismatch multiplayer isolation prevents. Each environment
    // gets its own active save; the account is shared.
    const environment = resolveGameEnvironment(event);
    const isTest = event.queryStringParameters?.test === "true";
    const checkOnly = event.queryStringParameters?.checkOnly === "true";
    const forceNew = event.queryStringParameters?.forceNew === "true";

    // Find existing active arcade game
    let game = (await db.select().from(schema.games).where(
        and(
            eq(schema.games.ownerId, userId),
            eq(schema.games.isSingleplayer, true),
            eq(schema.games.status, 'active'),
            eq(schema.games.environment, environment)
        )
    ).limit(1))[0];

    if (forceNew && game) {
        console.log(`[ARCADE] Force-terminating existing session ${game.gameId} for User ${userId}`);
        await db.update(schema.games).set({ 
            status: 'terminated',
            updatedAt: new Date()
        }).where(eq(schema.games.gameId, game.gameId));
        game = undefined as any; // Force creation logic to run
    }

    if (checkOnly) {
        if (!game) {
            return {
                statusCode: 200,
                body: JSON.stringify({ exists: false }),
                headers: { "Content-Type": "application/json" },
            };
        }

        const players = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, game.gameId));
        const botStats = players
            .filter(p => p.team.startsWith("BOT_"))
            .map(p => {
                const state = JSON.parse(p.robotState as string);
                return { name: state.name, coins: state.coins };
            });

        return {
            statusCode: 200,
            body: JSON.stringify({
                exists: true,
                gameId: game.gameId,
                turn: game.currentTurn,
                botCount: botStats.length,
                botStats
            }),
            headers: { "Content-Type": "application/json" },
        };
    }

    if (!game) {
        console.log(`[ARCADE] Initializing new session for User ${userId}`);
        
        const botCountParam = event.queryStringParameters?.botCount;
        const requestedBotCount = botCountParam ? parseInt(botCountParam) : 3;
        const botCount = Math.min(Math.max(requestedBotCount, 1), 9);
        const requestedGridSize = Number.parseInt(event.queryStringParameters?.gridSize || "", 10);
        const gridSize = Number.isFinite(requestedGridSize)
            ? Math.min(20, Math.max(4, Math.round(requestedGridSize / 2) * 2))
            : GRID_SIZE;
        const coinsToWinParam = event.queryStringParameters?.coinsToWin;
        const requestedCoinsToWin = Number.parseInt(coinsToWinParam || "", 10);
        const coinsToWin = Number.isFinite(requestedCoinsToWin)
            ? Math.min(MAX_COINS_TO_WIN, Math.max(1, requestedCoinsToWin))
            : COINS_TO_WIN;
        const enabledHazardsParam = event.queryStringParameters?.enabledHazards;
        const enabledHazards = enabledHazardsParam === undefined
            ? undefined
            : enabledHazardsParam.split(",").filter(Boolean);
        const turnSequencing = "INTERLEAVED";

        const { walls, coins, hazards } = generateBoardElements(isTest, gridSize, enabledHazards);
        const cardHandSizeParam = Number.parseInt(event.queryStringParameters?.cardHandSize || "", 10);
        const cardHandSize = Number.isFinite(cardHandSizeParam)
            ? normalizeCardHandSize(cardHandSizeParam)
            : GAME_DEFAULTS.cardHandSize;
        const enabledCards = resolveEnabledCards(event.queryStringParameters?.enabledCards, event.queryStringParameters?.specialMoves);
        const boardSettings = { gridSize, walls, coins, hazards, isTest, coinsToWin, enabledHazards, turnSequencing, specialMoves: normalizeSpecialMoves(event.queryStringParameters?.specialMoves), cardHandSize, enabledCards };

        // Create new game
        const name = generateGameName(); // or specific arcade name
        const newGame = await db.insert(schema.games).values({
            status: 'active',
            environment,
            isSingleplayer: true,
            ownerId: userId,
            currentTurn: 1,
            settings: JSON.stringify(boardSettings),
            name: `${name} (Arcade)`
        }).returning();
        
        game = newGame[0];
        const gameId = game.gameId;

        // Add Player 1
        const playerStart = getArenaStartPositions(gridSize)[0];
        const initialRobotState: RobotState = {
            id: `player-${userId}`,
            team: Team.PLAYER,
            name: username,
            position: playerStart,
            facing: getFacingTowardCenter(playerStart, gridSize),
            maxHp: 100,
            currentHp: 100,
            coins: 0,
            color: "cyan",
            skipCommandFlag: false,
            cardHand: dealHand(cardHandSize, Math.random, enabledCards),
        };

        await db.insert(schema.gamePlayers).values({
            gameId: gameId,
            userId,
            team: "PLAYER_1",
            robotState: JSON.stringify(initialRobotState)
        });

        // Add AI Bots
        const botStarts = getBotStartPositions(gridSize);
        const botConfigs = BOT_CONFIGS.map((config, i) => ({
            ...config,
            pos: botStarts[i],
            facing: getFacingTowardCenter(botStarts[i], gridSize)
        }));

        for (let i = 0; i < botCount; i++) {
            const config = botConfigs[i];
            const botState: RobotState = {
                id: `bot-${i}`,
                team: Team.ENEMY,
                name: config.name,
                position: config.pos,
                facing: config.facing,
                maxHp: 100,
                currentHp: 100,
                coins: 0,
                color: config.color,
                skipCommandFlag: false,
                cardHand: dealHand(cardHandSize, Math.random, enabledCards),
            };
            await db.insert(schema.gamePlayers).values({
                gameId: gameId, userId: null, team: `BOT_${i + 1}`,
                robotState: JSON.stringify(botState)
            });
        }
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ gameId: game.gameId }),
      headers: { "Content-Type": "application/json" },
    };

  } catch (error: any) {
    console.error("Get arcade game error:", error);
    return { statusCode: 500, body: error.message };
  }
};