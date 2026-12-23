import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { assertTokenScope } from "./utils/apiTokens";
import { getDbClient } from "./utils/db";
import { apiRateLimit } from "./utils/rateLimit";
import { mpBotsEnabled, addBotToGame, parseSettings } from "./utils/multiplayerBots";
import {
  ensureGameEnvironmentColumn,
  gameNotInEnvironmentResponse,
  isInEnvironment,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";

/** Host controls for multiplayer bots: add / fill / remove. Flag-gated. */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") return { statusCode: 405, body: JSON.stringify({ message: "Method Not Allowed" }) };
  const authHeader = event.headers.authorization || event.headers.Authorization;
  if (!authHeader?.startsWith("Bearer ")) return { statusCode: 401, body: JSON.stringify({ message: "Unauthorized. Missing token." }) };
  let userId: string;
  try {
    const decoded = await verifyNeonToken(authHeader.split(" ")[1]);
    userId = decoded.userId;
    assertTokenScope(decoded as any, "manage-bots", "POST");
  } catch (err: any) {
    // Scope violations are 403, not a bad-token 401.
    if (err?.statusCode === 403) return { statusCode: 403, body: JSON.stringify({ message: err.message }) };
    return { statusCode: 401, body: JSON.stringify({ message: "Unauthorized. Invalid token." }) };
  }
  const rl = apiRateLimit(event, "manage-bots", 20, userId);
  if (rl.response) return rl.response;
  if (!mpBotsEnabled()) return { statusCode: 403, body: JSON.stringify({ message: "Multiplayer bots are not enabled." }) };
  try {
    const db = getDbClient();
    await ensureGameEnvironmentColumn(db);
    const environment = resolveGameEnvironment(event);
    const { gameId, action } = JSON.parse(event.body || "{}");
    if (!gameId || !["add", "fill", "remove"].includes(action)) {
      return { statusCode: 400, body: JSON.stringify({ message: "gameId and action add|fill|remove are required." }) };
    }
    const game = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];
    if (!game || !isInEnvironment(game, environment)) return gameNotInEnvironmentResponse(rl.headers);
    if (game.status !== "waiting") return { statusCode: 400, body: JSON.stringify({ message: "Bots can only change while waiting." }) };
    let players = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
    const host = players.find(p => p.team === "PLAYER_1" && p.userId === userId);
    if (!host) return { statusCode: 403, body: JSON.stringify({ message: "Only the host can manage bots." }) };
    const settings = parseSettings(game.settings);
    if (settings.humansOnly && action !== "remove") {
      return { statusCode: 400, body: JSON.stringify({ message: "This match is humans only." }) };
    }
    if (action === "remove") {
      const bots = players.filter(p => !p.userId);
      if (!bots.length) return { statusCode: 400, body: JSON.stringify({ message: "No bots to remove." }) };
      await db.delete(schema.gamePlayers).where(eq(schema.gamePlayers.id, bots[bots.length - 1].id));
    } else {
      const maxPlayers = settings.maxPlayers || 4;
      const target = action === "fill" ? maxPlayers : players.length + 1;
      while (players.length < target && await addBotToGame(db, game, players)) {
        players = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
      }
    }
    players = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
    return { statusCode: 200, body: JSON.stringify({
      message: "Bots updated.", gameId,
      humanCount: players.filter(p => p.userId).length,
      botCount: players.filter(p => !p.userId).length,
    }), headers: { "Content-Type": "application/json", ...rl.headers } };
  } catch (error: any) {
    console.error("Manage bots error:", error);
    return { statusCode: 500, body: JSON.stringify({ message: "Internal Server Error" }) };
  }
};
