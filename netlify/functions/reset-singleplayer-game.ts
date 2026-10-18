import { getSavedRobotAppearance } from "./utils/appearance";
import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import {
    generateBoardElements,
    getArenaStartPositions,
    getFacingTowardCenter,
} from "../../src/game/boardGenerator";
import { GRID_SIZE } from "../../constants";
import { RobotState, Team } from "../../src/types";
import { generateGameName } from "./utils/nameGenerator";
import { getDbClient } from "./utils/db";

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  const authHeader = event.headers.authorization || event.headers.Authorization;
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
    const appearance = await getSavedRobotAppearance(db, userId);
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
        // Neon HTTP batches execute as one transaction; do not await individual builders.
        // Keep defect reports while unlinking their optional context before deleting the game.
        await db.batch([
            db.update(schema.defectReports).set({ gameId: null }).where(eq(schema.defectReports.gameId, gameId)),
            db.delete(schema.turnResults).where(eq(schema.turnResults.gameId, gameId)),
            db.delete(schema.gameMoves).where(eq(schema.gameMoves.gameId, gameId)),
            db.delete(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId)),
            db.delete(schema.games).where(eq(schema.games.gameId, gameId)),
        ]);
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

    const startPositions = getArenaStartPositions(GRID_SIZE, 4);
    const initialRobotState: RobotState = {
        id: `player-${userId}`, team: Team.PLAYER, name: username,
        position: startPositions[0], facing: getFacingTowardCenter(startPositions[0], GRID_SIZE),
        maxHp: 100, currentHp: 100, coins: 0, ...appearance, skipCommandFlag: false
    };

    await db.insert(schema.gamePlayers).values({
        gameId: gameId, userId, team: "PLAYER_1",
        robotState: JSON.stringify(initialRobotState)
    });

    const botConfigs = [
        { name: "SIGMA", color: "fuchsia" },
        { name: "OMEGA", color: "orange" },
        { name: "DELTA", color: "purple" }
    ].map((config, index) => ({
        ...config,
        pos: startPositions[index + 1],
        facing: getFacingTowardCenter(startPositions[index + 1], GRID_SIZE),
    }));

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
    return { statusCode: 500, body: JSON.stringify({ message: "Internal Server Error" }), headers: { "Content-Type": "application/json" } };
  }
};
