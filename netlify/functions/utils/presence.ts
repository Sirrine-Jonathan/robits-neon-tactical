import { sql } from "drizzle-orm";

/** Lease is fresh for 5 minutes; heartbeat renews every 30s. */
export const PRESENCE_FRESH_MS = 5 * 60 * 1000;

/**
 * Drop users visibly viewing this game from a push recipient list.
 * Fail-open: if the presence table is not migrated yet, everyone
 * still gets notified exactly as before.
 */
export async function withoutPresentViewers(db: any, gameId: number, userIds: string[]): Promise<string[]> {
  if (!userIds.length) return userIds;
  try {
    const cutoff = new Date(Date.now() - PRESENCE_FRESH_MS).toISOString();
    const rows: any = await db.execute(sql`
      select user_id from game_presence
      where game_id = ${gameId} and last_seen_at > ${cutoff}
    `);
    const list = Array.isArray(rows) ? rows : rows?.rows || [];
    const present = new Set(list.map((r: any) => r.user_id));
    return userIds.filter((id) => !present.has(id));
  } catch {
    return userIds;
  }
}
