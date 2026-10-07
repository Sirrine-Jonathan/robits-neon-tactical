import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { generateBoardElements } from "../../src/game/boardGenerator";
import { GRID_SIZE } from "../../constants";
import { RobotState, Team, Direction } from "../../src/types";
import { generateGameName } from "./utils/nameGenerator";
import { getDbClient } from "./utils/db";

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
    const isTest = event.queryStringParameters?.test === "true";
    const checkOnly = event.queryStringParameters?.checkOnly === "true";
    const forceNew = event.queryStringParameters?.forceNew === "true";

    // Find existing active arcade game
    let game = (await db.select().from(schema.games).where(
        and(
            eq(schema.games.ownerId, userId),
            eq(schema.games.isSingleplayer, true),
            eq(schema.games.status, 'active')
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
        const coinsToWinParam = event.queryStringParameters?.coinsToWin;
        const coinsToWin = coinsToWinParam ? parseInt(coinsToWinParam) : 10;

        const { walls, coins, hazards } = generateBoardElements(isTest);
        const boardSettings = { gridSize: GRID_SIZE, walls, coins, hazards, isTest, coinsToWin };

        // Create new game
        const name = generateGameName(); // or specific arcade name
        const newGame = await db.insert(schema.games).values({
            status: 'active',
            isSingleplayer: true,
            ownerId: userId,
            currentTurn: 1,
            settings: JSON.stringify(boardSettings),
            name: `${name} (Arcade)`
        }).returning();
        
        game = newGame[0];
        const gameId = game.gameId;

        // Add Player 1
        const initialRobotState: RobotState = {
            id: `player-${userId}`,
            team: Team.PLAYER,
            name: username,
            position: { x: 0, y: 0 },
            facing: Direction.SOUTH,
            maxHp: 100,
            currentHp: 100,
            coins: 0,
            color: "cyan",
            skipCommandFlag: false
        };

        await db.insert(schema.gamePlayers).values({
            gameId: gameId,
            userId,
            team: "PLAYER_1",
            robotState: JSON.stringify(initialRobotState)
        });

        // Add AI Bots
        const botConfigs = [
            { name: "SIGMA", pos: { x: GRID_SIZE - 1, y: 0 }, color: "fuchsia", facing: Direction.SOUTH },
            { name: "OMEGA", pos: { x: 0, y: GRID_SIZE - 1 }, color: "orange", facing: Direction.NORTH },
            { name: "DELTA", pos: { x: GRID_SIZE - 1, y: GRID_SIZE - 1 }, color: "purple", facing: Direction.NORTH },
            { name: "ALPHA", pos: { x: Math.floor(GRID_SIZE / 2) - 1, y: 0 }, color: "lime", facing: Direction.SOUTH },
            { name: "BETA", pos: { x: Math.floor(GRID_SIZE / 2), y: GRID_SIZE - 1 }, color: "yellow", facing: Direction.NORTH },
            { name: "GAMMA", pos: { x: 0, y: Math.floor(GRID_SIZE / 2) - 1 }, color: "rose", facing: Direction.EAST },
            { name: "ZETA", pos: { x: GRID_SIZE - 1, y: Math.floor(GRID_SIZE / 2) }, color: "sky", facing: Direction.WEST },
            { name: "ETA", pos: { x: 2, y: 0 }, color: "amber", facing: Direction.SOUTH },
            { name: "THETA", pos: { x: GRID_SIZE - 3, y: GRID_SIZE - 1 }, color: "emerald", facing: Direction.NORTH }
        ];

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
                skipCommandFlag: false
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