import { sql } from "drizzle-orm";

/**
 * User blocking (migration drizzle/0013_user-blocks.sql).
 *
 * A block is one-directional in storage (blocker -> blocked) but
 * symmetric in effect: neither side sees the other's joinable
 * games, search results, friend/recent-opponent lists, or full
 * profile, and neither can join, invite, friend, play again, or accept
 * a challenge involving the other. Games both players already
 * joined stay visible and playable so an active game is never
 * stranded mid-game; blocking only stops new contact.
 *
 * Raw SQL like challenges/entitlement so the table can be created
 * idempotently on first use: a deploy that lands before the
 * migration is run by hand still works.
 */

let tableReady: Promise<void> | null = null;

export function ensureUserBlocksTable(db: any): Promise<void> {
  if (!tableReady) {
    tableReady = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS user_blocks (
          blocker_id text NOT NULL,
          blocked_id text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (blocker_id, blocked_id),
          CHECK (blocker_id <> blocked_id)
        )`);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx
        ON user_blocks (blocked_id)`);
    })().catch((error) => {
      tableReady = null;
      throw error;
    });
  }
  return tableReady;
}

const rowsOf = (result: any): any[] =>
  Array.isArray(result) ? result : result?.rows ?? [];

export interface BlockRow {
  blocker_id: string;
  blocked_id: string;
}

/**
 * Pure: the set of user ids hidden from `viewerId` by block rows in
 * either direction (people the viewer blocked plus people who
 * blocked the viewer).
 */
export function hiddenUserIds(rows: BlockRow[], viewerId: string): Set<string> {
  const hidden = new Set<string>();
  for (const row of rows) {
    if (row.blocker_id === viewerId) hidden.add(row.blocked_id);
    if (row.blocked_id === viewerId) hidden.add(row.blocker_id);
  }
  hidden.delete(viewerId);
  return hidden;
}

/**
 * Pure: may `viewerId` see/join a game with these human
 * participants? A game the viewer already joined stays visible
 * (active matches are never stranded); any other game containing a
 * hidden participant is hidden entirely, both ways.
 */
export function gameVisibleToViewer(
  participantIds: (string | null | undefined)[],
  viewerId: string,
  hidden: Set<string>
): boolean {
  if (participantIds.includes(viewerId)) return true;
  return !participantIds.some((id) => !!id && hidden.has(id));
}

/** All block rows touching this user, either direction. */
export async function fetchBlockRows(db: any, userId: string): Promise<BlockRow[]> {
  await ensureUserBlocksTable(db);
  return rowsOf(
    await db.execute(sql`
      SELECT blocker_id, blocked_id FROM user_blocks
      WHERE blocker_id = ${userId} OR blocked_id = ${userId}`)
  ) as BlockRow[];
}

/** Ids hidden from this viewer by blocks in either direction. */
export async function fetchHiddenUserIds(db: any, userId: string): Promise<Set<string>> {
  return hiddenUserIds(await fetchBlockRows(db, userId), userId);
}

/** True when either user has blocked the other. */
export async function isBlockedEitherWay(
  db: any,
  a: string,
  b: string
): Promise<boolean> {
  if (a === b) return false;
  await ensureUserBlocksTable(db);
  const rows = rowsOf(
    await db.execute(sql`
      SELECT 1 AS hit FROM user_blocks
      WHERE (blocker_id = ${a} AND blocked_id = ${b})
         OR (blocker_id = ${b} AND blocked_id = ${a})
      LIMIT 1`)
  );
  return rows.length > 0;
}

/**
 * Block `blockedId`. Also removes friendships in both directions so
 * neither side keeps a one-tap invite path to the other. The
 * blocked user is not notified.
 */
export async function blockUser(db: any, blockerId: string, blockedId: string): Promise<void> {
  await ensureUserBlocksTable(db);
  await db.batch([
    db.execute(sql`
      INSERT INTO user_blocks (blocker_id, blocked_id)
      VALUES (${blockerId}, ${blockedId})
      ON CONFLICT DO NOTHING`),
    db.execute(sql`
      DELETE FROM friendships
      WHERE (user_id = ${blockerId} AND friend_id = ${blockedId})
         OR (user_id = ${blockedId} AND friend_id = ${blockerId})`),
  ]);
}

export async function unblockUser(db: any, blockerId: string, blockedId: string): Promise<void> {
  await ensureUserBlocksTable(db);
  await db.execute(sql`
    DELETE FROM user_blocks
    WHERE blocker_id = ${blockerId} AND blocked_id = ${blockedId}`);
}

/** Users this viewer has blocked (not who blocked the viewer). */
export async function listBlockedUsers(
  db: any,
  userId: string
): Promise<{ userId: string; username: string }[]> {
  await ensureUserBlocksTable(db);
  const rows = rowsOf(
    await db.execute(sql`
      SELECT u.user_id AS "userId", u.username AS username
      FROM user_blocks b
      JOIN users u ON u.user_id = b.blocked_id
      WHERE b.blocker_id = ${userId}
      ORDER BY b.created_at ASC`)
  );
  return rows.map((r: any) => ({ userId: r.userId, username: r.username }));
}
