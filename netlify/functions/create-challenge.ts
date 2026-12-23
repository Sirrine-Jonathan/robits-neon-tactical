import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { lockedResponseIfLocked } from "./utils/entitlement";
import { rolloutResponseIfDisabled } from "./utils/rollout";
import { requireAuth, json } from "./utils/requireAuth";
import { apiRateLimit, checkRateLimit, rateLimited } from "./utils/rateLimit";
import { generateGameName } from "./utils/nameGenerator";
import { generatePublicId, resolveGame } from "./utils/publicId";
import { insertChallenge, challengeView } from "./utils/challengeDb";
import { addBotToGame, mpBotsEnabled } from "./utils/multiplayerBots";
import {
  generateBoardElements,
  getArenaStartPositions,
  getFacingTowardCenter,
} from "../../src/game/boardGenerator";
import { PLAYER_COLORS } from "../../src/game/constants";
import { normalizeSpecialMoves } from "../../src/game/specials";
import {
  sanitizeFinishedBattle,
  snapshotFromBattle,
} from "../../src/game/challenge";
import { BattleState, Team } from "../../src/types";

/**
 * Create a challenge link from a finished game.
 *
 * Arcade: the finished battle is client-reported (arcade runs
 * locally) and sanitized/clamped server-side; it only sets a score
 * target and a board setup, so it can never grant multiplayer.
 * Multiplayer: the finished game is read from the database, the
 * challenger must have played in it and be unlocked, and a waiting
 * match is created with the challenger seated and labeled bots
 * filling every seat except the recipient's.
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { message: "Method Not Allowed" });
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Log in to create a challenge link." });
  const rl = apiRateLimit(event, "create-challenge", 10, userId);
  if (rl.response) return rl.response;
  // Creation is rate-limited on the web path too, not only /api.
  const burst = checkRateLimit(`challenge-create:${userId}`, 10, 60_000);
  if (!burst.ok) return rateLimited(10, burst.retryAfterSec);

  try {
    const db = getDbClient();
    const body = JSON.parse(event.body || "{}");
    const me = (await db.select().from(schema.users)
      .where(eq(schema.users.userId, userId)).limit(1))[0];
    const challengerName = me?.username || "Operator";

    if (body.kind === "arcade") {
      const sanitized = sanitizeFinishedBattle(body.battle);
      if ("error" in sanitized) return json(400, { message: sanitized.error });
      const battle = sanitized.battle;
      battle.playerRobot = { ...battle.playerRobot, name: challengerName };
      const snapshot = snapshotFromBattle(battle, {
        name: challengerName,
        robotId: battle.playerRobot.id,
      });
      const row = await insertChallenge(db, {
        kind: "arcade",
        source: body.source,
        challengerId: userId,
        challengerName,
        snapshot,
      });
      return json(201, {
        challenge: challengeView(row, userId),
        path: `/challenge/${row.id}`,
      }, rl.headers);
    }

    if (body.kind !== "multiplayer") {
      return json(400, { message: "Challenge kind must be arcade or multiplayer." });
    }
    const locked = await lockedResponseIfLocked(db, userId);
    if (locked) return locked;
    const rolloutBlocked = rolloutResponseIfDisabled("multiplayer");
    if (rolloutBlocked) return rolloutBlocked;

    const original = body.gameId == null ? null : await resolveGame(db, String(body.gameId));
    if (!original) return json(404, { message: "Game not found." });
    if (original.isSingleplayer) {
      return json(400, { message: "Arcade games use arcade challenges." });
    }
    if (original.status !== "completed") {
      return json(400, { message: "Challenge links are created from a finished match." });
    }
    const originalPlayers = await db.select().from(schema.gamePlayers)
      .where(eq(schema.gamePlayers.gameId, original.gameId));
    const challengerSeat = originalPlayers.find((p: any) => p.userId === userId);
    if (!challengerSeat) {
      return json(403, { message: "Only players from the finished match can challenge from it." });
    }

    const old = JSON.parse(original.settings || "{}");
    const gridSize = old.gridSize || 12;
    const maxPlayers = Math.max(2, old.maxPlayers || 4);
    const robots = originalPlayers.map((p: any) => {
      let state: any = {};
      try { state = JSON.parse(p.robotState); } catch { /* defaults below */ }
      return {
        ...state,
        id: String(p.id),
        userId: p.userId || undefined,
        isBot: !p.userId,
        name: state.name || `Robot ${p.id}`,
        team: p.userId === userId ? Team.PLAYER : Team.ENEMY,
        role: p.team,
      };
    });
    const challengerRobot = robots.find((r: any) => r.userId === userId);
    const finalBattle: BattleState = {
      gridSize,
      coinsToWin: old.coinsToWin || 10,
      turn: Team.PLAYER,
      phase: "PROGRAMMING",
      isThinking: false,
      playerRobot: challengerRobot,
      enemies: robots.filter((r: any) => r.userId !== userId),
      walls: old.walls || [],
      coins: old.coins || [],
      hazards: old.hazards || [],
      turnCount: original.currentTurn || 1,
      turnSequencing: "INTERLEAVED",
      specialMoves: normalizeSpecialMoves(old.specialMoves),
      bullets: old.bullets || [],
      mines: old.mines || [],
    };
    const snapshot = snapshotFromBattle(finalBattle, {
      name: challengerName,
      robotId: challengerRobot.id,
    });

    // Waiting match: same settings, fresh board (like a rematch),
    // challenger seated as host, labeled bots in every seat except
    // the one reserved for the challenge recipient.
    const { walls, coins, hazards } = generateBoardElements(false, gridSize, old.enabledHazards);
    const settings: any = {
      gridSize, walls, coins, hazards,
      coinsToWin: old.coinsToWin, maxPlayers,
      enabledHazards: old.enabledHazards,
      turnSequencing: "INTERLEAVED",
      turnDeadlineHours: old.turnDeadlineHours,
      specialMoves: normalizeSpecialMoves(old.specialMoves),
      humansOnly: false,
      fillWithBots: mpBotsEnabled(),
      challengeOf: original.gameId,
    };
    let newGame: any = null;
    for (let attempt = 0; attempt < 20 && !newGame; attempt++) {
      try {
        const inserted = await db.insert(schema.games).values({
          status: "waiting",
          publicId: generatePublicId(),
          currentTurn: 1,
          settings: JSON.stringify(settings),
          name: generateGameName() + (attempt > 5 ? ` ${attempt}` : ""),
        }).returning();
        newGame = inserted[0];
      } catch (e: any) {
        if (!(e.message?.includes("unique constraint") || e.code === "23505")) throw e;
      }
    }
    if (!newGame) return json(500, { message: "Could not create the challenge match." });

    const starts = getArenaStartPositions(gridSize, maxPlayers);
    const challengerState = {
      id: "TEMP_ID", userId, role: "PLAYER_1", team: Team.PLAYER,
      name: challengerName,
      position: starts[0], facing: getFacingTowardCenter(starts[0], gridSize),
      maxHp: 100, currentHp: 100, coins: 0,
      color: PLAYER_COLORS[0].name, skipCommandFlag: false,
    };
    await db.insert(schema.gamePlayers).values({
      gameId: newGame.gameId, userId, team: "PLAYER_1",
      robotState: JSON.stringify(challengerState),
    });
    const seated: any[] = [{ userId, robotState: JSON.stringify(challengerState) }];
    if (mpBotsEnabled()) {
      while (seated.length < maxPlayers - 1) {
        const inserted = await addBotToGame(db, newGame, seated);
        if (!inserted) break;
        seated.push({ userId: null, robotState: inserted });
      }
    }

    const row = await insertChallenge(db, {
      kind: "multiplayer",
      source: body.source,
      challengerId: userId,
      challengerName,
      sourceGameId: original.gameId,
      targetGameId: newGame.gameId,
      snapshot,
    });
    settings.challengeId = row.id;
    await db.update(schema.games)
      .set({ settings: JSON.stringify(settings), updatedAt: new Date() })
      .where(eq(schema.games.gameId, newGame.gameId));

    return json(201, {
      challenge: challengeView(row, userId, {
        publicId: newGame.publicId,
        status: "waiting",
        seatsOpen: Math.max(0, maxPlayers - seated.length),
      }),
      path: `/challenge/${row.id}`,
    }, rl.headers);
  } catch (error: any) {
    console.error("Create challenge error:", error);
    return json(500, { message: "Internal Server Error" });
  }
};
