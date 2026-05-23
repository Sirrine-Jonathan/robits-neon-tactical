import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";
import { RobotState, Team, Direction } from "../../src/types"; 
import { GRID_SIZE, MAX_PLAYERS, PLAYER_COLORS } from "../../constants"; // Import constants

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      body: JSON.stringify({ message: "Method Not Allowed" }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // 1. Authentication
  const authHeader = event.headers.authorization || event.headers.Authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Missing token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  const token = authHeader.split(" ")[1];
  let userId: string;
  let username: string;

  try {
    const decoded = await verifyNeonToken(token);
    userId = decoded.userId;
    username = decoded.name || decoded.email?.split('@')[0] || "Unknown";
  } catch (error) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  try {
    const db = getDbClient();
    const { gameId } = JSON.parse(event.body || "{}");

    if (!gameId) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: "Game ID is required." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    // 2. Check game status and player count
    const game = (
      await db
        .select()
        .from(schema.games)
        .where(eq(schema.games.gameId, gameId))
        .limit(1)
    )[0];
    if (!game) {
      return {
        statusCode: 404,
        body: JSON.stringify({ message: "Game not found." }),
        headers: { "Content-Type": "application/json" },
      };
    }
    
    let currentGridSize = GRID_SIZE;
    let maxPlayers = MAX_PLAYERS;
    try {
        const settings = JSON.parse(game.settings || "{}");
        if (settings.gridSize) currentGridSize = settings.gridSize;
        if (settings.maxPlayers) maxPlayers = settings.maxPlayers;
    } catch(e) {}

    if (game.status !== "waiting") {
      return {
        statusCode: 400,
        body: JSON.stringify({
          message: `Game is not in 'waiting' status. Current status: ${game.status}`,
        }),
        headers: { "Content-Type": "application/json" },
      };
    }

    const playersInGame = await db
      .select()
      .from(schema.gamePlayers)
      .where(eq(schema.gamePlayers.gameId, gameId));
    if (playersInGame.length >= maxPlayers) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: "Game is full." }),
        headers: { "Content-Type": "application/json" },
      };
    }
    if (playersInGame.some((p) => p.userId === userId)) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: "You have already joined this game." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    // 3. Add user as a player
    // Define starting positions for up to 10 players based on currentGridSize
    const startPositions = [
        { x: 0, y: 0 },
        { x: currentGridSize - 1, y: currentGridSize - 1 },
        { x: currentGridSize - 1, y: 0 },
        { x: 0, y: currentGridSize - 1 },
        { x: Math.floor(currentGridSize / 2) - 1, y: 0 },
        { x: Math.floor(currentGridSize / 2), y: currentGridSize - 1 },
        { x: 0, y: Math.floor(currentGridSize / 2) - 1 },
        { x: currentGridSize - 1, y: Math.floor(currentGridSize / 2) },
        { x: Math.min(2, currentGridSize - 1), y: 0 },
        { x: Math.max(0, currentGridSize - 3), y: currentGridSize - 1 }
    ];
    const playerColors = PLAYER_COLORS.map(c => c.name);
    const playerFacings = [
        Direction.SOUTH, Direction.NORTH, Direction.SOUTH, Direction.NORTH,
        Direction.SOUTH, Direction.NORTH, Direction.EAST, Direction.WEST,
        Direction.SOUTH, Direction.NORTH
    ];

    const playerIndex = playersInGame.length;
    const initialRobotState: RobotState = {
      id: "TEMP_ID", // Will be replaced by serial ID on fetch
      team: Team.PLAYER,
      name: username, // Use username from token
      position: startPositions[playerIndex],
      facing: playerFacings[playerIndex],
      maxHp: 100,
      currentHp: 100,
      coins: 0,
      color: playerColors[playerIndex],
      skipCommandFlag: false,
    };

    await db.insert(schema.gamePlayers).values({
      gameId,
      userId,
      team: `PLAYER_${playerIndex + 1}`,
      robotState: JSON.stringify(initialRobotState),
    });

    console.log(`[JOIN GAME] User ${userId} (${username}) joined Match ${gameId}. Slot: ${playerIndex + 1}`);

    // 4. Note: Game status is no longer automatically set to 'active'.
    // The host must start the game manually.

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: `Successfully joined game ${gameId}.`,
        gameId,
      }),
      headers: { "Content-Type": "application/json" },
    };
  } catch (error: any) {
    console.error("Join game error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error joining game.",
        error: error.message,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
