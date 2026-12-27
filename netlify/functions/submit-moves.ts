import type { Handler } from "@netlify/functions";
import { dispatchForNotifications } from "./utils/webhookDispatch";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { assertTokenScope } from "./utils/apiTokens";
import { processTurnExecution } from "./gameEngine";
import { getDbClient } from "./utils/db";
import { lockedResponseIfLocked } from "./utils/entitlement";
import { rolloutResponseIfDisabled } from "./utils/rollout";
import { apiRateLimit } from "./utils/rateLimit";
import { isPastTurnDeadline } from "./utils/turnDeadline";
import { CONSTANT_MOVES, commandLimitFor } from "../../src/game/specials";
import { CARD_TYPES, normalizeCardHandSize, resolveEnabledCards, validateCardAction } from "../../src/game/cards";
import { mpBotsEnabled } from "./utils/multiplayerBots";
import { lockBotMoves } from "./utils/botMoves";
import {
  ensureGameEnvironmentColumn,
  gameEnvironmentOf,
  gameNotInEnvironmentResponse,
  isInEnvironment,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";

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
    assertTokenScope(decoded as any, "submit-moves", event.httpMethod || "GET");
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

  const rl = apiRateLimit(event, "submit-moves", 20, userId);
  if (rl.response) return rl.response;

  try {
    const db = getDbClient();
    await ensureGameEnvironmentColumn(db);
    const environment = resolveGameEnvironment(event);
    const { gameId, turnNumber, moves, cardTrashId } = JSON.parse(event.body || "{}");

    if (!gameId || turnNumber === undefined || !Array.isArray(moves)) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: "Game ID, turn number, and moves array are required." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    const game = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];
    if (game && !isInEnvironment(game, environment)) {
      // Moves only ever execute under the mechanics of the
      // environment the match was created in. Checked before
      // participation so cross-environment ids leak nothing.
      return gameNotInEnvironmentResponse(rl.headers);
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
    if (game && !game.isSingleplayer) {
      // Kill switch / stage drop stops existing matches too, not just
      // create/join. Singleplayer arcade submits are never gated.
      const rolloutBlocked = rolloutResponseIfDisabled("multiplayer");
      if (rolloutBlocked) return rolloutBlocked;
      const locked = await lockedResponseIfLocked(db, userId);
      if (locked) return locked;
    }
    if (!game) {
      return { statusCode: 400, body: JSON.stringify({ message: "Game does not exist." }) };
    }

    if (game.status !== 'active') {
      const settings = JSON.parse(game.settings || "{}");
      const message = settings.rematchOf && !(settings.rematchOptIns || []).includes(userId)
        ? "Opt in to the play-again game before locking a program. The board opens once the new game starts."
        : "The battle has not started yet. Programs can be locked once it starts.";
      return { statusCode: 409, body: JSON.stringify({ message }) };
    }

    if (game.currentTurn !== turnNumber) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: `Moves can only be submitted for turn ${game.currentTurn}.` }),
        headers: { "Content-Type": "application/json" },
      };
    }

    const isTimeout = isPastTurnDeadline(game);

    const existingMoves = await db.select().from(schema.gameMoves).where(
      and(
        eq(schema.gameMoves.gameId, gameId),
        eq(schema.gameMoves.playerId, gamePlayer.id),
        eq(schema.gameMoves.turnNumber, turnNumber)
      )
    );

    if (!isTimeout) {
        const settings = JSON.parse(game.settings || "{}");
        // New submissions: constant moves (Left, Forward, Right,
        // Stay) plus cards. Backward/Shoot/Shield/Blast/Mine/Laser
        // as bare constants are rejected; play the card instead.
        // Already-locked legacy programs still execute in rules.
        const allowedTypes = new Set<string>([...CONSTANT_MOVES, ...CARD_TYPES]);
        const myRobot = (() => { try { return JSON.parse(gamePlayer.robotState); } catch { return {}; } })();
        const limit = commandLimitFor(myRobot, PLAYER_MAX_COMMANDS);
        // Cards take register slots: total commands (cards
        // included) cannot exceed this turn's slot limit.
        if (moves.length > limit) {
            return { statusCode: 400, body: JSON.stringify({ message: limit < PLAYER_MAX_COMMANDS ? `Blast drain: only ${limit} command slots this turn (cards take a slot).` : `Max ${PLAYER_MAX_COMMANDS} commands (cards take a slot).` }) };
        }
        if (moves.some((m: any) => !m || !allowedTypes.has(m.type))) {
            return { statusCode: 400, body: JSON.stringify({ message: `Moves must use constant moves (${CONSTANT_MOVES.join(", ")}) or card commands (${CARD_TYPES.join(", ")}) with the cardId of a card in your card hand. Backward, Shoot, Shield, Blast, Mine, and Laser are cards now, not constants.` }) };
        }
        // Cards: any number may be played, each taking a
        // register slot, validated against the real hand
        // stored server-side. The trash type is never revealed.
        const cardError = validateCardAction({
            cardHandSize: normalizeCardHandSize(settings.cardHandSize),
            enabledCards: resolveEnabledCards(settings.enabledCards, settings.specialMoves),
            hand: myRobot.cardHand,
            commands: moves,
            cardTrashId: typeof cardTrashId === "string" ? cardTrashId : null,
        });
        if (cardError) {
            return { statusCode: 400, body: JSON.stringify({ message: cardError }) };
        }
        
        if (existingMoves.length > 0) {
            return { statusCode: 409, body: JSON.stringify({ message: "Moves already locked for this turn." }) };
        } else {
            await db.insert(schema.gameMoves).values({
                gameId, playerId: gamePlayer.id, turnNumber,
                moves: JSON.stringify({
                    commands: moves,
                    cardTrashId: typeof cardTrashId === "string" && cardTrashId ? cardTrashId : null,
                }),
                lockedAt: new Date(),
            });
        }
    }

    const allPlayers = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
    
    // On a multiplayer timeout the turn executes with auto-STAY for
    // anyone who never locked, bots included; do not lock fresh bot
    // programs into a timed-out turn.
    if (game.isSingleplayer || (mpBotsEnabled() && !isTimeout)) {
        await lockBotMoves(db, game, allPlayers, turnNumber);
    }

    const submittedMoves = await db.select().from(schema.gameMoves).where(
        and(eq(schema.gameMoves.gameId, gameId), eq(schema.gameMoves.turnNumber, turnNumber))
    );
    
    console.log(`[LOCK ${gameId} T${turnNumber}] Slot ${gamePlayer.team} submitted. Total: ${submittedMoves.length}/${allPlayers.length}`);

    let turnExecuted = false;
    if (submittedMoves.length === allPlayers.length || isTimeout) {
        console.log(`[LOCK ${gameId} T${turnNumber}] All slots locked. Processing...`);
        turnExecuted = await processTurnExecution(db, gameId, turnNumber, allPlayers, submittedMoves);
        
        if (turnExecuted) {
             const notificationValues = allPlayers
                 .filter(p => p.userId !== null && p.userId !== userId)
                 .map(p => ({
                     userId: p.userId!,
                     type: "turn_execution",
                     title: "Turn Executed",
                     message: `Turn ${turnNumber} for Game #${gameId} has been executed. View the results now.`,
                     payload: JSON.stringify({ gameId, turnNumber, environment: gameEnvironmentOf(game) }),
                 }));

             if (notificationValues.length > 0) {
                 await db.insert(schema.notifications).values(notificationValues);
        await dispatchForNotifications(db, notificationValues);
             }
        }
    }

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: isTimeout
          ? "The turn deadline passed before your program locked in, so your robit auto-STAYed this turn."
          : "Request processed successfully.",
        gameId,
        turnNumber,
        turnExecuted,
        deadlinePassed: isTimeout,
      }),
      headers: { "Content-Type": "application/json", ...rl.headers },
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