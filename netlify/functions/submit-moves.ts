import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and, gt } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { processTurnExecution } from "./gameEngine";
import { getEnemyMove } from "../../services/geminiService";
import { CommandType, Team } from "../../src/types";
import { getDbClient } from "./utils/db";

const PLAYER_MAX_COMMANDS = 7; 

export const handler: Handler = async (event) => {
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
    const { gameId, turnNumber, moves } = JSON.parse(event.body || "{}");

    if (!gameId || turnNumber === undefined || !Array.isArray(moves)) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: "Game ID, turn number, and moves array are required." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    const gamePlayer = (await db.select().from(schema.gamePlayers).where(
        and(eq(schema.gamePlayers.gameId, gameId), eq(schema.gamePlayers.userId, userId))
    ).limit(1))[0];

    if (!gamePlayer) {
      return {
        statusCode: 403,
        body: JSON.stringify({ message: "Forbidden. You are not a player in this game." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    const game = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];
    if (!game) {
      return { statusCode: 400, body: JSON.stringify({ message: "Game does not exist." }) };
    }

    if (game.status !== 'active' && !(game.status === 'waiting' && turnNumber === 1)) {
      return { statusCode: 400, body: JSON.stringify({ message: `Game is not active.` }) };
    }

    if (game.currentTurn !== turnNumber) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: `Moves can only be submitted for turn ${game.currentTurn}.` }),
        headers: { "Content-Type": "application/json" },
      };
    }

    const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
    const now = new Date();
    const isTimeout = !game.isSingleplayer && (now.getTime() - new Date(game.lastTurnAt).getTime()) > TWENTY_FOUR_HOURS;

    const existingMoves = await db.select().from(schema.gameMoves).where(
      and(
        eq(schema.gameMoves.gameId, gameId),
        eq(schema.gameMoves.playerId, gamePlayer.id),
        eq(schema.gameMoves.turnNumber, turnNumber)
      )
    );

    if (!isTimeout) {
        if (moves.length > PLAYER_MAX_COMMANDS) {
            return { statusCode: 400, body: JSON.stringify({ message: `Max ${PLAYER_MAX_COMMANDS} commands.` }) };
        }
        
        if (existingMoves.length > 0) {
            return { statusCode: 409, body: JSON.stringify({ message: "Moves already locked for this turn." }) };
        } else {
            await db.insert(schema.gameMoves).values({
                gameId, playerId: gamePlayer.id, turnNumber,
                moves: JSON.stringify(moves), lockedAt: new Date(),
            });
        }
    }

    const allPlayers = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
    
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
            const botMoves = await db.select().from(schema.gameMoves).where(
                and(eq(schema.gameMoves.playerId, bot.id), eq(schema.gameMoves.turnNumber, turnNumber))
            );

            if (botMoves.length === 0) {
                const res = await getEnemyMove({
                    gridSize: gameSettings.gridSize,
                    playerRobot: robots.find(r => r.id === gamePlayer.id.toString()) as any, 
                    enemies: robots as any, // Include all robots so bot can find itself
                    walls: gameSettings.walls,
                    coins: gameSettings.coins,
                    hazards: gameSettings.hazards,
                    turnCount: game.currentTurn,
                    coinsToWin: gameSettings.coinsToWin || 10,
                    phase: 'PROGRAMMING',
                    turn: Team.PLAYER,
                    isThinking: false,
                    isTest: gameSettings.isTest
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

    const submittedMoves = await db.select().from(schema.gameMoves).where(
        and(eq(schema.gameMoves.gameId, gameId), eq(schema.gameMoves.turnNumber, turnNumber))
    );
    
    console.log(`[LOCK ${gameId} T${turnNumber}] Slot ${gamePlayer.team} submitted. Total: ${submittedMoves.length}/${allPlayers.length}`);

    let turnExecuted = false;
    if (submittedMoves.length === allPlayers.length || isTimeout) {
        console.log(`[LOCK ${gameId} T${turnNumber}] All slots locked. Processing...`);
        turnExecuted = await processTurnExecution(db, gameId, turnNumber, allPlayers, submittedMoves);
        
        if (turnExecuted) {
            // Turn execution is already committed. Reminder delivery is best-effort so
            // a presence/migration/notification failure cannot make clients retry a
            // turn that has already advanced.
            try {
                const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
                const activeViewers = await db.select({ userId: schema.presence.userId })
                    .from(schema.presence)
                    .where(
                        and(
                            eq(schema.presence.gameId, gameId),
                            gt(schema.presence.lastSeenAt, fiveMinutesAgo)
                        )
                    );
                const activeViewerIds = new Set(activeViewers.map(v => v.userId));

                const notificationValues = allPlayers
                    .filter(p => p.userId !== null && p.userId !== userId && !activeViewerIds.has(p.userId))
                    .map(p => ({
                        userId: p.userId!,
                        type: "turn_execution",
                        title: "Turn Executed",
                        message: `Turn ${turnNumber} for Game #${gameId} has been executed. View the results now.`,
                        payload: JSON.stringify({ gameId, turnNumber }),
                    }));

                if (notificationValues.length > 0) {
                    await db.insert(schema.notifications).values(notificationValues);
                }
            } catch {
                console.warn("[submit-moves] Turn reminders were not delivered after execution.");
            }
        }
    }

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: "Request processed successfully.",
        gameId,
        turnNumber,
        turnExecuted,
      }),
      headers: { "Content-Type": "application/json" },
    };

  } catch (error: any) {
    console.error("Submit moves error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Internal Server Error", error: error.message }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
