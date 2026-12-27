import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and, or, like, inArray } from "drizzle-orm";
import { BattleState, RobotState, Team } from "../../src/types"; 
import { processTurnExecution } from "./gameEngine";
import { verifyNeonToken } from "./utils/auth";
import { assertTokenScope } from "./utils/apiTokens";
import { getDbClient } from "./utils/db";
import { apiRateLimit } from "./utils/rateLimit";
import { isPastTurnDeadline } from "./utils/turnDeadline";
import { resolveGame, ensurePublicId } from "./utils/publicId";
import { profileImageUrls } from "./utils/s3";
import { fetchPatternStyles, fetchProfileImageColumns, fetchRobotShapes } from "./utils/profileImagesDb";
import { normalizeSpecialMoves } from "../../src/game/specials";
import {
  cleanHand, normalizeCardHandSize, normalizeEnabledCards, resolveEnabledCards, parseProgramSubmission,
  publicRobot, redactExecutionLog, redactHistory,
} from "../../src/game/cards";
import {
  visibleMines,
  executionLogForViewer,
  historyForViewer,
} from "../../src/game/mineVisibility";
import { mpBotsEnabled, tickBotHostedGame } from "./utils/multiplayerBots";
import { lockBotMoves } from "./utils/botMoves";
import {
  ensureGameEnvironmentColumn,
  gameNotInEnvironmentResponse,
  isInEnvironment,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";

/** Parse a JSON column; one malformed row must not 500 the game. */
function safeJsonParse(value: unknown): any {
  if (typeof value !== "string" || !value) return null;
  try { return JSON.parse(value); } catch { return null; }
}

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "GET") {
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

  try {
    const decoded = await verifyNeonToken(token);
    userId = decoded.userId;
    assertTokenScope(decoded as any, "get-game-state", event.httpMethod || "GET");
  } catch (error: any) {
    // Token scope violations are 403, not a bad-token 401.
    if (error?.statusCode === 403) {
      return {
        statusCode: 403,
        body: JSON.stringify({ message: error.message }),
        headers: { "Content-Type": "application/json" },
      };
    }
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  const rl = apiRateLimit(event, "get-game-state", 60, userId);
  if (rl.response) return rl.response;

  try {
    const db = getDbClient();
    await ensureGameEnvironmentColumn(db);
    const environment = resolveGameEnvironment(event);

    // Extract gameId from path parameters
    const pathParts = event.path.split('/');
    const gameIdParam = pathParts[pathParts.length - 1]; // Assuming /get-game-state/{gameId}

    let gameId = 0;
    if (gameIdParam === 'arcade') {
        // Find active singleplayer game for this user
        const activeGame = await db.query.games.findFirst({
          where: and(
              eq(schema.games.ownerId, userId),
              eq(schema.games.isSingleplayer, true),
              eq(schema.games.status, 'active'),
              eq(schema.games.environment, environment)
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
    }

    // 2. Fetch game details (numeric legacy id or unguessable publicId)
    let game = gameIdParam === 'arcade'
        ? (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0]
        : await resolveGame(db, gameIdParam);
    if (game) gameId = game.gameId;

    if (game && !isInEnvironment(game, environment)) {
      // Active/waiting/completed matches from another environment
      // (share links included) do not resolve here: mechanics may
      // differ, so neither play nor playback crosses over.
      return gameNotInEnvironmentResponse(rl.headers);
    }
    if (!game) {
      console.error(`[GET GAME STATE] Game ${gameId} not found.`);
      return {
        statusCode: 404,
        body: JSON.stringify({ message: "Game not found." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    // 3. Check if user is a participant (Direct query for efficiency)
    const playerRecord = await db.select().from(schema.gamePlayers).where(
        and(eq(schema.gamePlayers.gameId, gameId), eq(schema.gamePlayers.userId, userId))
    ).limit(1);
    const currentUserPlayer = playerRecord[0];

    if (!currentUserPlayer) {
      // Share-link view for non-players (no spectate mode): waiting
      // games show a join prompt; active games show only standings;
      // completed games include full playback history. Current-turn
      // locked moves are never exposed.
      const publicId = await ensurePublicId(db, game);
      const players = await db.select().from(schema.gamePlayers)
        .where(eq(schema.gamePlayers.gameId, gameId));
      const settings = safeJsonParse(game.settings) ?? {};
      let history: any[] = [];
      if (game.status === 'completed') {
        const rows = await db.select().from(schema.turnResults)
          .where(eq(schema.turnResults.gameId, gameId))
          .orderBy(schema.turnResults.turnNumber);
        // Spectators are non-placers for every mine, and hands
        // are private: apply both playback filters.
        history = redactHistory(historyForViewer(rows.map((h: any) => ({
          turnNumber: h.turnNumber,
          executionLog: safeJsonParse(h.executionLog),
          movesData: safeJsonParse(h.movesData) ?? [],
        })), null));
      }
      return {
        statusCode: 200,
        body: JSON.stringify({
          spectator: true,
          gameId: game.gameId,
          publicId,
          gameName: game.name,
          gameStatus: game.status,
          currentTurn: game.currentTurn,
          maxPlayers: settings.maxPlayers || 4,
          specialMoves: normalizeSpecialMoves(settings.specialMoves),
          cardHandSize: normalizeCardHandSize(settings.cardHandSize),
          enabledCards: resolveEnabledCards(settings.enabledCards, settings.specialMoves),
          gridSize: settings.gridSize || 12,
          coinsToWin: settings.coinsToWin || 10,
          // Board layout so completed-match playback for share-link
          // viewers renders walls/hazards through the real board
          // renderer, same as the player view.
          walls: settings.walls || [],
          hazards: settings.hazards || [],
          players: players.map((p: any) => {
            const rs = safeJsonParse(p.robotState) ?? {};
            return { username: rs.name || `Robot ${p.id}`, coins: rs.coins || 0, team: p.team, isBot: !p.userId, isHost: p.team === 'PLAYER_1', cardCount: cleanHand(rs.cardHand).length };
          }).sort((a: any, b: any) => b.coins - a.coins),
          history,
        }),
        headers: { "Content-Type": "application/json", ...rl.headers },
      };
    }

    console.log(`[GET GAME STATE] User ${userId} viewing Game ${gameId}. Status: ${game.status}`);

    let gamePlayers = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));

    // Bot-host tick: a human sitting in the game room must see the
    // match auto-start (full, or 30m after the first human joined)
    // without anyone loading the lobby. Best-effort.
    if (game.status === 'waiting' && !game.isSingleplayer) {
        try {
            if (await tickBotHostedGame(db, gameId, environment)) {
                const refreshed = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];
                if (refreshed) {
                    game = refreshed;
                    gamePlayers = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
                }
            }
        } catch (e) { console.error('bot-host tick failed', e); }
    }

    // Bot pre-lock: after each bot's seeded delay, its program locks
    // from public state, before/independent of human programs.
    if (mpBotsEnabled() && game.status === 'active' && !game.isSingleplayer) {
        try { await lockBotMoves(db, game, gamePlayers, game.currentTurn, { respectDelay: true }); }
        catch (e) { console.error('bot pre-lock failed', e); }
    }

    // --- PROACTIVE EXECUTION CHECK ---
    // Check if the current turn is actually "ready" but hasn't executed yet.
    let currentTurnMoves = await db.select().from(schema.gameMoves).where(
        and(eq(schema.gameMoves.gameId, gameId), eq(schema.gameMoves.turnNumber, game.currentTurn))
        );
        const isTimeout = isPastTurnDeadline(game);
        if ((currentTurnMoves.length === gamePlayers.length || (isTimeout && currentTurnMoves.length > 0)) && 
        (game.status === 'active' || (game.status === 'waiting' && game.currentTurn === 1 && currentTurnMoves.length > 0))) {
        
        console.log(`[SYNC ${gameId}] Turn ${game.currentTurn} is ready for execution...`);
        const executed = await processTurnExecution(db, gameId, game.currentTurn, gamePlayers, currentTurnMoves);
        if (executed) {
            console.log(`[SYNC ${gameId}] Turn executed successfully.`);
            // Re-fetch the game after execution to get the NEW currentTurn and executionLog
            const refreshedGame = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];
            if (refreshedGame) {
                game = refreshedGame;
                gamePlayers = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
                currentTurnMoves = await db.select().from(schema.gameMoves).where(
                    and(eq(schema.gameMoves.gameId, gameId), eq(schema.gameMoves.turnNumber, game.currentTurn))
                );
            }
        }
    }
    // ---------------------------------

    const hasLockedMoves = currentTurnMoves.some(m => m.playerId === currentUserPlayer.id);
    const userMovesData = currentTurnMoves.find(m => m.playerId === currentUserPlayer.id);
    const lockedProgram = userMovesData ? parseProgramSubmission(userMovesData.moves) : null;
    const lockedMoves = lockedProgram ? lockedProgram.commands : null;
    // Own trash choice only; its card type is never exposed to anyone.
    const lockedCardTrashId = lockedProgram?.cardTrashId ?? null;

    // Map lock status for all players to display in Scoreboard
    const playerLockStatus = currentTurnMoves.map(m => ({
        playerId: m.playerId.toString(),
        lockedAt: m.lockedAt
    }));

    // 4. Construct BattleState
    let gameSettings: any = {};
    try { gameSettings = JSON.parse(game.settings || "{}"); } catch { gameSettings = {}; }
    
    // Profile images for robot backgrounds (preset pattern, else
    // avatar, else solid on the client). One lookup for all human players.
    const humanIds = [...new Set(gamePlayers.map(p => p.userId).filter(Boolean))] as string[];
    // Cosmetic enrichment must fail soft: a profile/pattern lookup error
    // degrades to solid robots, never 500s the whole game state.
    const imageUrlsByUser = new Map<string, Awaited<ReturnType<typeof profileImageUrls>>>();
    let robotShapesByUser = new Map<string, string | null>();
    let patternStylesByUser = new Map<string, any>();
    try {
        const imageCols = await fetchProfileImageColumns(db, humanIds);
        await Promise.all(humanIds.map(async (id) => {
            imageUrlsByUser.set(id, await profileImageUrls(imageCols.byUser.get(id)));
        }));
        robotShapesByUser = await fetchRobotShapes(db, humanIds);
        patternStylesByUser = await fetchPatternStyles(db, humanIds);
    } catch (e) {
        console.error('get-game-state profile enrichment failed, continuing without it', e);
    }

    // Convert robot states from JSON string to object
    const robots = gamePlayers.map(p => {
        const robotState = safeJsonParse(p.robotState) ?? {};
        // Private hands: only the requesting player's robot carries
        // card types. Everyone else is reduced to a public count,
        // bots included.
        const visibleState = p.userId === userId
            ? { ...robotState, cardHand: cleanHand(robotState.cardHand), cardCount: cleanHand(robotState.cardHand).length }
            : publicRobot(robotState);
        return {
            ...visibleState,
            id: p.id.toString(), // Always use game_players.id as the canonical ID
            dbId: p.id,
            userId: p.userId || undefined,
            isBot: !p.userId,
            name: robotState.name ? robotState.name : `Robot ${p.id}`,
            role: p.team,
            ...(p.userId ? imageUrlsByUser.get(p.userId) : undefined),
            robotShape: p.userId ? robotShapesByUser.get(p.userId) ?? null : null,
            ...(p.userId ? patternStylesByUser.get(p.userId) : undefined),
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
                coinsToWin: gameSettings.coinsToWin || 10,
                turn: Team.PLAYER, // Always PLAYER in programming phase for the current user
                phase: "PROGRAMMING", // Always start in programming phase when loading
                isThinking: false,
                playerRobot: playerRobot,
                enemies: enemies,
                walls: gameSettings.walls,
                coins: gameSettings.coins,
                hazards: gameSettings.hazards,
                turnCount: game.currentTurn,
                turnSequencing: "INTERLEAVED",
                specialMoves: normalizeSpecialMoves(gameSettings.specialMoves),
                cardHandSize: normalizeCardHandSize(gameSettings.cardHandSize),
                enabledCards: resolveEnabledCards(gameSettings.enabledCards, gameSettings.specialMoves),
                bullets: gameSettings.bullets || [],
                // Hidden mines: a viewer only ever receives their
                // own mines in programming state.
                mines: visibleMines(gameSettings.mines || [], currentUserPlayer.id.toString()),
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
            // We look for notifications with type 'invite' and payload containing the gameId
            // And ensure the user is NOT already in the game
            const invites = await db.select({
                username: schema.users.username,
                userId: schema.notifications.userId
            })
            .from(schema.notifications)
            .leftJoin(schema.users, eq(schema.notifications.userId, schema.users.userId))
            .where(and(
                eq(schema.notifications.type, "invite"),
                or(like(schema.notifications.payload, `%"gameId":${gameId}%`), like(schema.notifications.payload, `%"gameId":"${gameId}"%`))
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
                    publicId: await ensurePublicId(db, game),
                    gameName: game.name,
                    gameStatus: game.status,
                    isSingleplayer: game.isSingleplayer,
                    hasLockedMoves: hasLockedMoves,
                    lockedMoves: lockedMoves,
                    lockedCardTrashId: lockedCardTrashId,
                    playerLockStatus: playerLockStatus,
                    outstandingInvites: outstandingInvites.map(i => i.username), // Return list of usernames
                    currentTurn: game.currentTurn,
                    maxPlayers: gameSettings.maxPlayers || 10,
                    botHosted: !!gameSettings.botHosted,
                    humansOnly: !!gameSettings.humansOnly,
                    fillWithBots: !!gameSettings.fillWithBots,
                    challengeId: gameSettings.challengeId || null,
                    rematch: gameSettings.rematchOf ? {
                        of: gameSettings.rematchOf,
                        optIns: gameSettings.rematchOptIns || [],
                        playerUserIds: gamePlayers.map((p: any) => p.userId),
                    } : null,
                    // Latest log is live execution; completed is
                    // playback. History is always playback. Card
                    // hands are stripped in both.
                    executionLog: redactExecutionLog(executionLogForViewer(
                        safeJsonParse(game.executionLog),
                        currentUserPlayer.id.toString(),
                        game.status === 'completed' ? 'playback' : 'live'
                    )),
                    history: redactHistory(historyForViewer(history.map(h => ({
                        turnNumber: h.turnNumber,
                        executionLog: safeJsonParse(h.executionLog),
                        movesData: safeJsonParse(h.movesData) ?? []
                    })), currentUserPlayer.id.toString()))
                }),
                headers: { "Content-Type": "application/json", ...rl.headers },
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