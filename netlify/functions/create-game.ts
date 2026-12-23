import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import {
    generateBoardElements,
    getArenaStartPositions,
    getFacingTowardCenter,
} from "../../src/game/boardGenerator";
import { GAME_DEFAULTS } from "../../src/game/defaults";
import { parseCreateGameSettings } from "./utils/createGameSettings";
import { apiRateLimit } from "./utils/rateLimit";
import { RobotState, Team } from "../../src/types";
import { generateGameName } from "./utils/nameGenerator";
import { generatePublicId } from "./utils/publicId";
import { verifyNeonToken } from "./utils/auth";
import { assertTokenScope } from "./utils/apiTokens";
import { getDbClient } from "./utils/db";
import { lockedResponseIfLocked } from "./utils/entitlement";
import { rolloutResponseIfDisabled } from "./utils/rollout";
// Classic is an unlinked arcade mode at /classic, open to everyone
// who knows the path. It is not a multiplayer match type, so reject
// Classic creation requests uniformly.
function requestsClassicMode(
    query: Record<string, string | undefined> | null | undefined,
    body: unknown
): boolean {
    const isClassic = (value: unknown) =>
        typeof value === "string" && value.trim().toLowerCase() === "classic";
    if (query && (isClassic(query.mode) || isClassic(query.gameMode))) {
        return true;
    }
    if (body && typeof body === "object") {
        const record = body as Record<string, unknown>;
        if (isClassic(record.mode) || isClassic(record.gameMode)) return true;
        if (record.classic === true) return true;
    }
    return false;
}
import {
    ensureGameEnvironmentColumn,
    resolveGameEnvironment,
} from "./utils/gameEnvironment";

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
    assertTokenScope(decoded as any, "create-game", event.httpMethod || "GET");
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

  const rl = apiRateLimit(event, "create-game", 10, userId);
  if (rl.response) return rl.response;

  try {
    const db = getDbClient();
    await ensureGameEnvironmentColumn(db);
    // Server-derived stamp: any environment in the request body or
    // query is ignored, so a client cannot create into production
    // from dev (or the reverse).
    const environment = resolveGameEnvironment(event);
    const locked = await lockedResponseIfLocked(db, userId);
    if (locked) return locked;
    const rolloutBlocked = rolloutResponseIfDisabled("multiplayer");
    if (rolloutBlocked) return rolloutBlocked;
    // Username may have changed since the JWT was issued; the users
    // table is authoritative for robotState.name.
    try {
        const me = (await db.select().from(schema.users)
            .where(eq(schema.users.userId, userId)).limit(1))[0];
        if (me?.username) username = me.username;
    } catch { /* fall back to JWT claim */ }

    const isTest = event.queryStringParameters?.test === "true";

    // Settings from query string or JSON body; any supplied value
    // must be valid (400 otherwise), omitted values keep defaults.
    let body: unknown = {};
    if (event.body) {
        try {
            body = JSON.parse(event.body);
        } catch {
            return {
              statusCode: 400,
              body: JSON.stringify({ message: "Request body must be valid JSON." }),
              headers: { "Content-Type": "application/json", ...rl.headers },
            };
        }
    }
    if (requestsClassicMode(event.queryStringParameters, body)) {
        return {
          statusCode: 400,
          body: JSON.stringify({
            message: "Classic is not available as a multiplayer match.",
          }),
          headers: { "Content-Type": "application/json", ...rl.headers },
        };
    }
    const parsed = parseCreateGameSettings(event.queryStringParameters, body);
    if (!parsed.ok) {
        return {
          statusCode: 400,
          body: JSON.stringify({ message: parsed.message }),
          headers: { "Content-Type": "application/json", ...rl.headers },
        };
    }
    const { gridSize, coinsToWin, maxPlayers, turnDeadlineHours, specialMoves, humansOnly, fillWithBots } = parsed.settings;

    const enabledHazards = event.queryStringParameters?.enabledHazards?.split(",") || [...GAME_DEFAULTS.enabledHazards];

    // 2. Generate Board
    const { walls, coins, hazards } = generateBoardElements(isTest, gridSize, enabledHazards);

    const boardSettings = {
        gridSize,
        walls,
        coins,
        hazards,
        isTest,
        coinsToWin,
        maxPlayers,
        enabledHazards,
        turnSequencing: "INTERLEAVED",
        turnDeadlineHours,
        specialMoves,
        humansOnly,
        fillWithBots
    };

    // 3. Create Game Record
    let gameId: number;
    let gameName = "";
    let publicId = "";
    let attempts = 0;
    while (true) {
        try {
            const name = generateGameName() + (attempts > 5 ? ` ${attempts}` : ""); // Start appending numbers if struggling
            const newGame = await db.insert(schema.games).values({
                status: 'waiting', publicId: (publicId = generatePublicId()),
                environment,
                currentTurn: 1,
                settings: JSON.stringify(boardSettings),
                name: name
            }).returning({ gameId: schema.games.gameId, name: schema.games.name, publicId: schema.games.publicId });

            gameId = newGame[0].gameId;
            gameName = newGame[0].name || name;
            publicId = newGame[0].publicId || publicId!;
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
        gameId,
        name: gameName,
        publicId,
        status: "waiting",
        settings: { maxPlayers, coinsToWin, gridSize, turnDeadlineHours, specials: specialMoves, specialMoves, enabledHazards },
        appliedSettings: { maxPlayers, coinsToWin, gridSize, turnDeadlineHours, specials: specialMoves },
        gameUrl: `/game/${publicId || gameId}`,
        shareLink: `/game/${publicId || gameId}`,
      }),
      headers: { "Content-Type": "application/json", ...rl.headers },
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
