import * as schema from "../../../db/schema";
import { eq } from "drizzle-orm";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/** 12-char unguessable id (~70 bits) for shareable game URLs. */
export function generatePublicId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** Resolve a URL param that may be a numeric id (legacy) or publicId. */
export async function resolveGame(db: any, param: string) {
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
    } catch { /* collision: retry */ }
  }
  return String(game.gameId);
}
