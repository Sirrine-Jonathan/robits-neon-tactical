import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import {
    generateBoardElements,
    getArenaStartPositions,
    getFacingTowardCenter,
} from "../../src/game/boardGenerator";
import { GAME_DEFAULTS } from "../../src/game/defaults";
import { normalizeSpecialMoves } from "../../src/game/specials";
import { ALLOWED_TURN_DEADLINE_HOURS } from "./utils/turnDeadline";
import { RobotState, Team } from "../../src/types";
import { generateGameName } from "./utils/nameGenerator";
import { generatePublicId } from "./utils/publicId";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";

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
    console.warn("Authentication failed: Missing or malformed Authorization header.");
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
    // Neon token might not have username, or it might be in 'name'. 
    // Ideally we fetch from DB if strict, but for game creation name defaults, we can use email or name claim.
    username = decoded.name || decoded.email?.split('@')[0] || `User_${userId.slice(0, 5)}`;
  } catch (error: any) {
    console.warn("Authentication failed: Invalid token.", { error: error.message });
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  try {
    const db = getDbClient();
    // Username may have changed since the JWT was issued; the users
    // table is authoritative for robotState.name.
    try {
        const me = (await db.select().from(schema.users)
            .where(eq(schema.users.userId, userId)).limit(1))[0];
        if (me?.username) username = me.username;
    } catch { /* fall back to JWT claim */ }

    const isTest = event.queryStringParameters?.test === "true";
    let gridSize: number = GAME_DEFAULTS.gridSize;
    const parsedGrid = parseInt(event.queryStringParameters?.gridSize || "");
    if (Number.isFinite(parsedGrid) && parsedGrid >= 4 && parsedGrid <= 24) gridSize = parsedGrid;

    const enabledHazards = event.queryStringParameters?.enabledHazards?.split(",") || [...GAME_DEFAULTS.enabledHazards];

    // 2. Generate Board
    const { walls, coins, hazards } = generateBoardElements(isTest, gridSize, enabledHazards);
    
    // Check for coinsToWin in body or query params
    let coinsToWin: number = GAME_DEFAULTS.coinsToWin;
    try {
        const body = JSON.parse(event.body || "{}");
        const parsed = parseInt(body.coinsToWin);
        if (Number.isFinite(parsed) && parsed > 0) coinsToWin = parsed;
    } catch(e) {}
    const parsedCoins = parseInt(event.queryStringParameters?.coinsToWin || "");
    if (Number.isFinite(parsedCoins) && parsedCoins > 0) coinsToWin = parsedCoins;

    let maxPlayers: number = GAME_DEFAULTS.maxPlayers;
    const parsedMax = parseInt(event.queryStringParameters?.maxPlayers || "");
    if (Number.isFinite(parsedMax) && parsedMax >= 2 && parsedMax <= 10) maxPlayers = parsedMax;

    const boardSettings = {
        gridSize,
        walls,
        coins,
        hazards,
        isTest,
        coinsToWin,
        maxPlayers,
        enabledHazards,
        turnSequencing: event.queryStringParameters?.turnSequencing === "INTERLEAVED" ? "INTERLEAVED" : "SEQUENTIAL",
        turnDeadlineHours: ALLOWED_TURN_DEADLINE_HOURS.includes(parseInt(event.queryStringParameters?.turnDeadlineHours || ""))
            ? parseInt(event.queryStringParameters!.turnDeadlineHours!)
            : GAME_DEFAULTS.turnDeadlineHours,
        specialMoves: normalizeSpecialMoves(event.queryStringParameters?.specialMoves)
    };

    // 3. Create Game Record
    let gameId: number;
    let attempts = 0;
    while (true) {
        try {
            const name = generateGameName() + (attempts > 5 ? ` ${attempts}` : ""); // Start appending numbers if struggling
            const newGame = await db.insert(schema.games).values({
                status: 'waiting', publicId: generatePublicId(),
                currentTurn: 1,
                settings: JSON.stringify(boardSettings),
                name: name
            }).returning({ gameId: schema.games.gameId, name: schema.games.name });

            gameId = newGame[0].gameId;
            console.log(`[CREATE GAME] New match initialized: ID ${gameId} "${newGame[0].name}" by User ${userId} (${username})`);
            break;
        } catch (e: any) {
            // Check for unique violation on name
            if (e.message?.includes("unique constraint") || e.code === "23505") {
                attempts++;
                if (attempts > 20) throw new Error("Failed to generate unique game name");
                continue;
            }
            throw e;
        }
    }

    // 4. Add Creator as Player 1
    const playerStart = getArenaStartPositions(gridSize, maxPlayers)[0];
    const initialRobotState: RobotState = {
        id: "TEMP_ID", // Will be replaced by serial ID on fetch
        userId,
        role: "PLAYER_1",
        team: Team.PLAYER, 
        name: username, // Use username from token
        position: playerStart,
        facing: getFacingTowardCenter(playerStart, gridSize),
        maxHp: 100,
        currentHp: 100,
        coins: 0,
        color: "cyan",
        skipCommandFlag: false
    };

    await db.insert(schema.gamePlayers).values({
        gameId,
        userId,
        team: "PLAYER_1", // Use descriptive team IDs for multiplayer
        robotState: JSON.stringify(initialRobotState)
    });

    return {
      statusCode: 201,
      body: JSON.stringify({
        message: "Game created successfully.",
        gameId: gameId,
      }),
      headers: { "Content-Type": "application/json" },
    };

  } catch (error: any) {
    console.error("Create game error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error creating game.",
      }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
