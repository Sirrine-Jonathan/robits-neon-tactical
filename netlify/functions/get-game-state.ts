import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and, like } from "drizzle-orm";
import { BattleState, RobotState, Team } from "../../types"; 
import { processTurnExecution } from "./gameEngine";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return {
      statusCode: 405,
      body: JSON.stringify({ message: "Method Not Allowed" }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // 1. Authentication
  const authHeader = event.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Missing token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  const token = authHeader.split(" ")[1];
  let userId: string;

  try {
    const decoded = await verifyNeonToken(token);
    userId = decoded.userId;
  } catch (error) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  try {
    const db = getDbClient();

    // Extract gameId from path parameters
    const pathParts = event.path.split('/');
    const gameIdParam = pathParts[pathParts.length - 1]; // Assuming /get-game-state/{gameId}

    let gameId: number;
    if (gameIdParam === 'arcade') {
        // Find active singleplayer game for this user
        const activeGame = await db.query.games.findFirst({
          where: and(
              eq(schema.games.ownerId, userId),
              eq(schema.games.isSingleplayer, true),
              eq(schema.games.status, 'active')
          )
        });
        
        if (!activeGame) {
             return {
              statusCode: 404,
              body: JSON.stringify({ message: "No active arcade game found." }),
              headers: { "Content-Type": "application/json" },
            };
        }
        gameId = activeGame.gameId;
    } else {
        gameId = parseInt(gameIdParam);
    }

    if (isNaN(gameId)) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: "Invalid Game ID provided." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    // 2. Fetch game details
    let game = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];

    if (!game) {
      return {
        statusCode: 404,
        body: JSON.stringify({ message: "Game not found." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    // 3. Check if user is a participant
    // Using a join to fetch current user's customization along with robot state
    const gamePlayers = await db
        .select({
            id: schema.gamePlayers.id,
            userId: schema.gamePlayers.userId,
            team: schema.gamePlayers.team,
            robotState: schema.gamePlayers.robotState,
            customColor: schema.users.robotColor,
            customShape: schema.users.robotShape,
            customSymbol: schema.users.robotSymbol,
            username: schema.users.username
        })
        .from(schema.gamePlayers)
        .leftJoin(schema.users, eq(schema.gamePlayers.userId, schema.users.userId))
        .where(eq(schema.gamePlayers.gameId, gameId));

    const currentUserPlayer = gamePlayers.find(p => p.userId === userId);

    if (!currentUserPlayer) {
      return {
        statusCode: 403,
        body: JSON.stringify({ message: "Forbidden. You are not a player in this game." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    // --- PROACTIVE EXECUTION CHECK ---
    // Check if the current turn is actually "ready" but hasn't executed yet.
    const currentTurnMoves = await db.select().from(schema.gameMoves).where(
        and(eq(schema.gameMoves.gameId, gameId), eq(schema.gameMoves.turnNumber, game.currentTurn))
    );

    const hasLockedMoves = currentTurnMoves.some(m => m.playerId === currentUserPlayer.id);
    const userMovesData = currentTurnMoves.find(m => m.playerId === currentUserPlayer.id);
    const lockedMoves = userMovesData ? JSON.parse(userMovesData.moves) : null;
    
    // Map lock status for all players to display in Scoreboard
    const playerLockStatus = currentTurnMoves.map(m => ({
        playerId: m.playerId.toString(),
        lockedAt: m.lockedAt
    }));

    const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
    const now = new Date();
    const isTimeout = (now.getTime() - new Date(game.lastTurnAt).getTime()) > TWENTY_FOUR_HOURS;

    if ((currentTurnMoves.length === gamePlayers.length || isTimeout) && 
        (game.status === 'active' || (game.status === 'waiting' && game.currentTurn === 1 && currentTurnMoves.length > 0))) {
        
        console.log(`[SYNC ${gameId}] Turn ${game.currentTurn} is ready for execution...`);
        // Re-fetch raw players for the engine because processTurnExecution expects the standard table objects
        const rawGamePlayers = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
        const executed = await processTurnExecution(db, gameId, game.currentTurn, rawGamePlayers, currentTurnMoves);
        if (executed) {
            console.log(`[SYNC ${gameId}] Turn executed successfully.`);
            // Re-fetch the game after execution to get the NEW currentTurn and executionLog
            game = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];
        }
    }
    // ---------------------------------

    // 4. Construct BattleState
    const gameSettings = JSON.parse(game.settings); // Assuming settings are JSON string
    
    // Convert robot states from JSON string to object
    const robots = gamePlayers.map(p => {
        const robotState = JSON.parse(p.robotState);
        return {
            ...robotState,
            id: p.id.toString(), // Always use game_players.id as the canonical ID
            userId: p.userId,
            role: p.team,
            // Override with latest customization if available
            color: p.customColor || robotState.color,
            shape: p.customShape || robotState.shape,
            symbol: p.customSymbol || robotState.symbol,
            name: p.username || robotState.name
        };
    });

    const playerRobotRaw = robots.find(r => r.userId === userId);
    if (!playerRobotRaw) {
        return {
            statusCode: 500,
            body: JSON.stringify({ message: "Error: Current user's robot not found in game players." }),
            headers: { "Content-Type": "application/json" },
        };
    }

    const playerRobot: RobotState = { ...playerRobotRaw, team: Team.PLAYER } as RobotState;
    const enemies: RobotState[] = robots
        .filter(r => r.userId !== userId) // This will include bots where userId is null
        .map(r => ({
            ...r,
            team: Team.ENEMY
        })) as RobotState[];

            const battleState: BattleState = {
                gridSize: gameSettings.gridSize,
                turn: Team.PLAYER, // Always PLAYER in programming phase for the current user
                phase: "PROGRAMMING", // Always start in programming phase when loading
                isThinking: false,
                playerRobot: playerRobot,
                enemies: enemies,
                walls: gameSettings.walls,
                coins: gameSettings.coins,
                hazards: gameSettings.hazards,
                turnCount: game.currentTurn,
                isTest: gameSettings.isTest
            };
    
            // 5. Fetch full match history
            const history = await db.select({
                turnNumber: schema.turnResults.turnNumber,
                executionLog: schema.turnResults.executionLog,
                movesData: schema.turnResults.movesData
            })
            .from(schema.turnResults)
            .where(eq(schema.turnResults.gameId, gameId))
            .orderBy(schema.turnResults.turnNumber);

            // 6. Fetch outstanding invites
            const invites = await db.select({
                username: schema.users.username,
                userId: schema.notifications.userId
            })
            .from(schema.notifications)
            .leftJoin(schema.users, eq(schema.notifications.userId, schema.users.userId))
            .where(and(
                eq(schema.notifications.type, "invite"),
                like(schema.notifications.payload, `%"gameId":${gameId}%`)
            ));

            // Filter out users who have already joined
            const joinedUserIds = new Set(gamePlayers.map(p => p.userId).filter(id => id !== null));
            const outstandingInvites = invites.filter(i => !joinedUserIds.has(i.userId));
    
            return {
                statusCode: 200,
                body: JSON.stringify({
                    message: "Game state fetched successfully.",
                    gameState: battleState,
                    gameId: game.gameId,
                    gameName: game.name,
                    gameStatus: game.status,
                    isSingleplayer: game.isSingleplayer,
                    hasLockedMoves: hasLockedMoves,
                    lockedMoves: lockedMoves,
                    playerLockStatus: playerLockStatus,
                    outstandingInvites: outstandingInvites.map(i => i.username), // Return list of usernames
                    currentTurn: game.currentTurn,
                    executionLog: game.executionLog ? JSON.parse(game.executionLog) : null,
                    history: history.map(h => ({
                        turnNumber: h.turnNumber,
                        executionLog: JSON.parse(h.executionLog),
                        movesData: h.movesData ? JSON.parse(h.movesData) : []
                    }))
                }),
                headers: { "Content-Type": "application/json" },
            };
  } catch (error: any) {
    console.error("Get game state error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error fetching game state.",
        error: error.message,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
