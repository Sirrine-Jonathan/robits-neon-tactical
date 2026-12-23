import * as schema from "../../../db/schema";
import { eq } from "drizzle-orm";
import { ensureGameEnvironmentColumn } from "./gameEnvironment";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/** 12-char unguessable id (~70 bits) for shareable game URLs. */
export function generatePublicId(): string {
  // Rejection sampling: 256 is not a multiple of the alphabet length,
  // so plain modulo would bias toward the first characters.
  const limit = 256 - (256 % ALPHABET.length);
  let id = "";
  while (id.length < 12) {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      if (b >= limit) continue;
      id += ALPHABET[b % ALPHABET.length];
      if (id.length === 12) break;
    }
  }
  return id;
}

/** Resolve a URL param that may be a numeric id (legacy) or publicId. */
export async function resolveGame(db: any, param: string) {
  // games.environment is declared in the schema; make sure the
  // column exists before selecting whole rows pre-migration.
  await ensureGameEnvironmentColumn(db);
  if (/^\d+$/.test(param)) {
    return (await db.select().from(schema.games)
      .where(eq(schema.games.gameId, parseInt(param))).limit(1))[0] || null;
  }
  return (await db.select().from(schema.games)
    .where(eq(schema.games.publicId, param)).limit(1))[0] || null;
}

/** Lazily backfill publicId for games created before it existed. */
export async function ensurePublicId(db: any, game: any): Promise<string> {
  if (game.publicId) return game.publicId;
  for (let attempt = 0; attempt < 5; attempt++) {
    const publicId = generatePublicId();
    try {
      await db.update(schema.games).set({ publicId })
        .where(eq(schema.games.gameId, game.gameId));
      game.publicId = publicId;
      return publicId;
    } catch (error: any) {
      // Only a unique-violation collision is worth retrying with a
      // fresh id; anything else (connection, schema) must surface.
      if (error?.code !== "23505" && error?.cause?.code !== "23505") throw error;
    }
  }
  return String(game.gameId);
}
