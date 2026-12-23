import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, count, or, and, lt, inArray } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { assertTokenScope } from "./utils/apiTokens";
import { getDbClient } from "./utils/db";
import { apiRateLimit } from "./utils/rateLimit";
import { turnDeadlineAt } from "./utils/turnDeadline";
import { fetchPatternStyles, fetchProfileImageColumns, fetchRobotShapes } from "./utils/profileImagesDb";
import { profileImageUrls } from "./utils/s3";
import { ensureMultiplayerBots } from "./utils/multiplayerBots";
import { deriveHost, withHostFlags } from "./utils/hostPlayer";
import {
  ensureGameEnvironmentColumn,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";
import { fetchHiddenUserIds, gameVisibleToViewer } from "./utils/blocks";

import { MAX_PLAYERS } from "../../constants";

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
    console.warn("Authentication failed: Missing or malformed Authorization header.", {
      hasHeader: !!authHeader,
      headerValue: authHeader ? "present" : "missing"
    });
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
    assertTokenScope(decoded as any, "list-games", event.httpMethod || "GET");
  } catch (error: any) {
    console.warn("Authentication failed: Invalid token.", {
      error: error.message,
      tokenPreview: token ? `${token.substring(0, 10)}...` : "none"
    });
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  const rl = apiRateLimit(event, "list-games", 30, userId);
  if (rl.response) return rl.response;

  try {
    const db = getDbClient();
    await ensureGameEnvironmentColumn(db);
    // Lobby/matchmaking/active-games are per-environment: dev and
    // previews never list (or bot-tend, or stale-cancel) production
    // matches, and production never sees theirs.
    const environment = resolveGameEnvironment(event);
    try { await ensureMultiplayerBots(db, environment); } catch (e) { console.error('mp bots ensure failed', e); }

    // 1.5 Auto-terminate games older than 3 days
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

    await db.update(schema.games)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(and(
        eq(schema.games.status, 'waiting'),
        eq(schema.games.environment, environment),
        lt(schema.games.createdAt, threeDaysAgo)
      ));

    // 1.5.5 Mark active games as abandoned if lastTurnAt > 3 days
    await db.update(schema.games)
      .set({ status: 'abandoned', updatedAt: new Date() })
      .where(and(
        eq(schema.games.status, 'active'),
        eq(schema.games.environment, environment),
        lt(schema.games.lastTurnAt, threeDaysAgo)
      ));

    // 1.6 Delete cancelled or abandoned games older than 1 day
    const oneDayAgo = new Date();
    oneDayAgo.setDate(oneDayAgo.getDate() - 1);

    const staleGames = await db.select({ gameId: schema.games.gameId })
      .from(schema.games)
      .where(and(
        or(eq(schema.games.status, 'cancelled'), eq(schema.games.status, 'abandoned')),
        eq(schema.games.environment, environment),
        lt(schema.games.updatedAt, oneDayAgo)
      ));

    if (staleGames.length > 0) {
      const staleGameIds = staleGames.map(g => g.gameId);
      
      // Delete dependent records first
      await db.delete(schema.gameMoves).where(inArray(schema.gameMoves.gameId, staleGameIds));
      await db.delete(schema.gamePlayers).where(inArray(schema.gamePlayers.gameId, staleGameIds));
      await db.delete(schema.games).where(inArray(schema.games.gameId, staleGameIds));
    }

    // 2. Query for waiting games and player counts
    const gamesWithPlayers = await db
      .select({
        gameId: schema.games.gameId,
        name: schema.games.name,
        status: schema.games.status,
        currentTurn: schema.games.currentTurn,
        createdAt: schema.games.createdAt,
        lastTurnAt: schema.games.lastTurnAt,
        settings: schema.games.settings,
        playersCount: count(schema.gamePlayers.id),
      })
      .from(schema.games)
      .leftJoin(schema.gamePlayers, eq(schema.games.gameId, schema.gamePlayers.gameId))
      .where(and(
        or(eq(schema.games.status, 'waiting'), eq(schema.games.status, 'active')),
        eq(schema.games.isSingleplayer, false),
        eq(schema.games.environment, environment)
      ))
      .groupBy(
        schema.games.gameId, 
        schema.games.name, 
        schema.games.status, 
        schema.games.currentTurn, 
        schema.games.createdAt, 
        schema.games.lastTurnAt,
        schema.games.settings
      );

    // 2.5 Enrich each game with its players (coins + locked-in status
    // for the current turn) so lobby cards can show who's in, the
    // score, and who we're still waiting on. Two extra queries total,
    // regardless of game count.
    const gameIds = gamesWithPlayers.map(g => g.gameId);
    const playerRows = gameIds.length ? await db
      .select({
        gameId: schema.gamePlayers.gameId,
        playerId: schema.gamePlayers.id,
        userId: schema.gamePlayers.userId,
        username: schema.users.username,
        team: schema.gamePlayers.team,
        robotState: schema.gamePlayers.robotState,
      })
      .from(schema.gamePlayers)
      .leftJoin(schema.users, eq(schema.gamePlayers.userId, schema.users.userId))
      .where(inArray(schema.gamePlayers.gameId, gameIds)) : [];

    const appearanceIds = [...new Set(playerRows.map(p => p.userId).filter(Boolean))] as string[];
    const appearanceCols = await fetchProfileImageColumns(db, appearanceIds);
    const appearanceShapes = await fetchRobotShapes(db, appearanceIds);
    const appearanceStyles = await fetchPatternStyles(db, appearanceIds);
    const appearanceUrls = new Map<string, Awaited<ReturnType<typeof profileImageUrls>>>();
    await Promise.all(appearanceIds.map(async (id) => {
      appearanceUrls.set(id, await profileImageUrls(appearanceCols.byUser.get(id)));
    }));

    const currentTurns = [...new Set(gamesWithPlayers.map(g => g.currentTurn))];
    const moveRows = gameIds.length ? await db
      .select({
        gameId: schema.gameMoves.gameId,
        playerId: schema.gameMoves.playerId,
        turnNumber: schema.gameMoves.turnNumber,
      })
      .from(schema.gameMoves)
      .where(and(
        inArray(schema.gameMoves.gameId, gameIds),
        inArray(schema.gameMoves.turnNumber, currentTurns)
      )) : [];

    // Per-game turn deadline (settings.turnDeadlineHours, default
    // 24h; see utils/turnDeadline). moveRows is filtered per
    // (gameId, currentTurn) below, so historical rows never count.
    const enrichedGames = gamesWithPlayers.map(game => {
      const lockedPlayerIds = new Set(
        moveRows
          .filter(m => m.gameId === game.gameId && m.turnNumber === game.currentTurn)
          .map(m => m.playerId)
      );
      const players = playerRows
        .filter(p => p.gameId === game.gameId)
        .map(p => {
          let coins = 0;
          let robotName: string | undefined;
          try {
            const robot = JSON.parse(p.robotState || "{}");
            if (typeof robot.coins === "number") coins = robot.coins;
            robotName = robot.name;
          } catch(e) {}
          return {
            username: p.username || robotName || "Unknown Operator",
            avatarUrl: p.userId ? appearanceUrls.get(p.userId)?.avatarUrl ?? null : null,
            patternPreset: p.userId ? appearanceUrls.get(p.userId)?.patternPreset ?? null : null,
            robotShape: p.userId ? appearanceShapes.get(p.userId) ?? null : null,
            ...(p.userId ? appearanceStyles.get(p.userId) : undefined),
            coins,
            team: p.team,
            isBot: !p.userId,
            hasLockedMoves: lockedPlayerIds.has(p.playerId),
            isYou: p.userId === userId,
          };
        })
        .sort((a, b) => b.coins - a.coins);
      // Host is the PLAYER_1 seat, never the coin-sorted first row.
      const playersWithHost = withHostFlags(players).map(
        ({ team: _team, ...player }) => player
      );
      let rematchOf: number | null = null;
      let rematchOptInCount = 0;
      try {
        const parsed = JSON.parse(game.settings || "{}");
        if (parsed.rematchOf) {
          rematchOf = parsed.rematchOf;
          rematchOptInCount = (parsed.rematchOptIns || []).length;
        }
      } catch(e) {}
      const { hostName, hostIsBot } = deriveHost(playersWithHost);
      return {
        ...game,
        hostName,
        hostIsBot,
        humanCount: playersWithHost.filter((p: any) => !p.isBot).length,
        botCount: playersWithHost.filter((p: any) => p.isBot).length,
        isRematch: rematchOf != null,
        rematchOf,
        rematchOptInCount,
        players: playersWithHost,
        lockedCount: playersWithHost.filter(p => p.hasLockedMoves).length,
        turnDeadlineAt: game.status === 'active' && game.lastTurnAt
          ? turnDeadlineAt(game).toISOString()
          : null,
      };
    });

    // 3. Get games where current user is a participant
    const userGames = await db
        .select({ gameId: schema.gamePlayers.gameId })
        .from(schema.gamePlayers)
        .where(eq(schema.gamePlayers.userId, userId));
    
    const userGameIds = new Set(userGames.map(g => g.gameId));

    // Blocking hides joinable games both ways: a waiting game with
    // any participant in a block relationship with the viewer is
    // not listed. Games the viewer already joined (myGames) stay
    // listed so an active game is never stranded.
    const hiddenIds = await fetchHiddenUserIds(db, userId);
    const participantIdsByGame = new Map<number, (string | null)[]>();
    for (const row of playerRows) {
      const list = participantIdsByGame.get(row.gameId) ?? [];
      list.push(row.userId);
      participantIdsByGame.set(row.gameId, list);
    }
    const availableGames = enrichedGames.filter(game => {
        if (!gameVisibleToViewer(participantIdsByGame.get(game.gameId) ?? [], userId, hiddenIds)) {
            return false;
        }
        let maxPlayers = MAX_PLAYERS;
        let isChallengeMatch = false;
        try {
            const settings = JSON.parse(game.settings || "{}");
            if (settings.maxPlayers) maxPlayers = settings.maxPlayers;
            // Challenge matches reserve their open seat for the link
            // recipient; they are not lobby inventory.
            isChallengeMatch = !!settings.challengeId;
        } catch(e) {}

        return game.status === 'waiting' &&
               game.playersCount < maxPlayers &&
               !isChallengeMatch &&
               !userGameIds.has(game.gameId);
    });

    const myGames = enrichedGames.filter(game => userGameIds.has(game.gameId));

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: "Games fetched successfully.",
        availableGames,
        myGames
      }),
      headers: { "Content-Type": "application/json", ...rl.headers },
    };

  } catch (error: any) {
    console.error("List games error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error listing games.",
        error: error.message,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
