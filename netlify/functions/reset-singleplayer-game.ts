import type { Handler } from "@netlify/functions";
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { generateBoardElements } from "../../src/game/boardGenerator";
import { GRID_SIZE } from "../../constants";
import { RobotState, Team, Direction } from "../../types";
import { generateGameName } from "./utils/nameGenerator";

if (!process.env.NETLIFY_DATABASE_URL) {
  throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql, { schema });

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") {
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
    // Find the existing active arcade game to "reset" (or cancel and create new)
    const existingGame = (await db.select().from(schema.games).where(
        and(
            eq(schema.games.ownerId, userId),
            eq(schema.games.isSingleplayer, true),
            eq(schema.games.status, 'active')
        )
    ).limit(1))[0];

    const isTest = event.queryStringParameters?.test === "true";
    console.log(`[ARCADE] Resetting session for User ${userId}. Test: ${isTest}`);

    // If existing game found, terminate it (or delete it to save space, but cancelling is safer for history)
    // Actually, 'reset' usually implies wiping clean.
    if (existingGame) {
        const gameId = existingGame.gameId;
        await db.delete(schema.turnResults).where(eq(schema.turnResults.gameId, gameId));
        await db.delete(schema.gameMoves).where(eq(schema.gameMoves.gameId, gameId));
        await db.delete(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
        await db.delete(schema.games).where(eq(schema.games.gameId, gameId));
    }

    // 2. Re-initialize immediately
    const { walls, coins, hazards } = generateBoardElements(isTest);
    const boardSettings = { 
        gridSize: GRID_SIZE, 
        walls, 
        coins, 
        hazards, 
        isTest 
    };
    
    const name = generateGameName();

    const newGame = await db.insert(schema.games).values({
        status: 'active',
        isSingleplayer: true,
        ownerId: userId,
        currentTurn: 1,
        settings: JSON.stringify(boardSettings),
        name: `${name} (Arcade)`
    }).returning();

    const gameId = newGame[0].gameId;

    const initialRobotState: RobotState = {
        id: `player-${userId}`, team: Team.PLAYER, name: username,
        position: { x: 0, y: 0 }, facing: Direction.SOUTH,
        maxHp: 100, currentHp: 100, coins: 0, color: "cyan", skipCommandFlag: false
    };

    await db.insert(schema.gamePlayers).values({
        gameId: gameId, userId, team: "PLAYER_1",
        robotState: JSON.stringify(initialRobotState)
    });

    const botConfigs = [
        { name: "SIGMA", pos: { x: GRID_SIZE - 1, y: 0 }, color: "fuchsia", facing: Direction.SOUTH },
        { name: "OMEGA", pos: { x: 0, y: GRID_SIZE - 1 }, color: "orange", facing: Direction.NORTH },
        { name: "DELTA", pos: { x: GRID_SIZE - 1, y: GRID_SIZE - 1 }, color: "purple", facing: Direction.NORTH }
    ];

    for (let i = 0; i < botConfigs.length; i++) {
        const config = botConfigs[i];
        const botState: RobotState = {
            id: `bot-${i}`, team: Team.ENEMY, name: config.name,
            position: config.pos, facing: config.facing,
            maxHp: 100, currentHp: 100, coins: 0, color: config.color, skipCommandFlag: false
        };
        await db.insert(schema.gamePlayers).values({
            gameId: gameId, userId: null, team: `BOT_${i + 1}`,
            robotState: JSON.stringify(botState)
        });
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ message: "Arcade session reset successfully.", gameId: gameId }),
      headers: { "Content-Type": "application/json" },
    };

  } catch (error: any) {
    console.error("Reset arcade error:", error);
    return { statusCode: 500, body: error.message };
  }
};
