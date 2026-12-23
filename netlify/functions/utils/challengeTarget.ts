import * as schema from "../../../db/schema";
import { eq } from "drizzle-orm";
import { ChallengeRow } from "./challengeDb";
import { ensurePublicId } from "./publicId";
import { gameEnvironmentOf, isInEnvironment } from "./gameEnvironment";

/** Waiting-match facts a multiplayer challenge recipient state needs. */
export async function challengeTargetInfo(db: any, row: ChallengeRow) {
  if (row.kind !== "multiplayer" || !row.target_game_id) return {};
  const game = (await db.select().from(schema.games)
    .where(eq(schema.games.gameId, row.target_game_id)).limit(1))[0];
  if (!game || !isInEnvironment(game, gameEnvironmentOf(row))) {
    return { status: "cancelled", seatsOpen: 0 };
  }
  const players = await db.select().from(schema.gamePlayers)
    .where(eq(schema.gamePlayers.gameId, game.gameId));
  let maxPlayers = 4;
  try {
    maxPlayers = JSON.parse(game.settings || "{}").maxPlayers || 4;
  } catch { /* default */ }
  return {
    game,
    players,
    publicId: await ensurePublicId(db, game),
    status: game.status,
    seatsOpen: Math.max(0, maxPlayers - players.length),
    maxPlayers,
  };
}
