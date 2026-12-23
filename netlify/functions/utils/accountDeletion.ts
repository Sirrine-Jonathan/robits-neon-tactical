import { sql } from "drizzle-orm";

/**
 * Self-service account deletion.
 *
 * Deletes the account and everything personal attached to it, while
 * preserving other players' game history: finished/active games keep
 * an anonymized "Deleted player" robot instead of the deleted user's
 * callsign. Waiting games drop the player (host transfers to the
 * next player, or the game is removed if nobody else is in it).
 * Active games are safe to leave: the anonymized robot simply never
 * locks a program, so the turn deadline auto-STAYs it like any
 * absent player.
 *
 * All writes land in one db.batch() (Neon HTTP has no interactive
 * transactions; batch is one server-side transaction), so a failure
 * leaves the account intact rather than half-deleted.
 */

export const DELETED_PLAYER_NAME = "Deleted player";

/** Escape LIKE wildcards in a user-controlled substring pattern. */
export function likeContains(value: string): string {
  return `%${value.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Typed confirmation must match the callsign exactly. */
export function confirmationMatches(input: unknown, username: string): boolean {
  return typeof input === "string" && input === username;
}

const rowsOf = (result: any): any[] =>
  Array.isArray(result) ? result : result?.rows ?? [];

/** Optional tables added by later migrations; skip when absent. */
const OPTIONAL_TABLES = [
  "friendships",
  "user_blocks",
  "game_presence",
  "api_tokens",
  "user_webhooks",
  "push_subscriptions",
  "push_preferences",
  "email_change_requests",
  "account_invite_codes",
] as const;

export interface DeletableUser {
  userId: string;
  username: string;
  email: string;
}

export async function deleteAccount(db: any, user: DeletableUser): Promise<void> {
  const { userId, username, email } = user;
  const quotedName = JSON.stringify(username);
  const quotedDeleted = JSON.stringify(DELETED_PLAYER_NAME);

  // Which optional tables exist on this database?
  const existing = new Set<string>();
  for (const table of OPTIONAL_TABLES) {
    const rows = rowsOf(
      await db.execute(sql`select to_regclass(${`public.${table}`}) as reg`)
    );
    if (rows[0]?.reg) existing.add(table);
  }

  // Waiting games where this user is host: transfer host to the
  // earliest-joined other human, or remove the game if alone.
  const hostGames = rowsOf(
    await db.execute(sql`
      select g.game_id
      from games g
      join game_players gp on gp.game_id = g.game_id
      where g.status = 'waiting' and g.is_singleplayer = false
        and gp.user_id = ${userId} and gp.team = 'PLAYER_1'
    `)
  );
  const hostTransfers: { gameId: number; nextPlayerId: number; nextUserId: string }[] = [];
  const emptyHostGames: number[] = [];
  for (const row of hostGames) {
    const gameId = Number(row.game_id);
    const next = rowsOf(
      await db.execute(sql`
        select id, user_id from game_players
        where game_id = ${gameId} and user_id is not null and user_id <> ${userId}
        order by joined_at asc, id asc limit 1
      `)
    )[0];
    if (next) {
      hostTransfers.push({
        gameId,
        nextPlayerId: Number(next.id),
        nextUserId: String(next.user_id),
      });
    } else {
      emptyHostGames.push(gameId);
    }
  }

  const statements: any[] = [];
  // db.batch needs prepared queries; raw sql`` has no _prepare, so
  // wrap each statement in db.execute(). That returns a lazy PgRaw
  // QueryPromise (nothing runs until awaited/batched), and batch
  // calls _prepare() on it inside the one server-side transaction.
  const push = (stmt: any) => statements.push(db.execute(stmt));

  // --- Games -------------------------------------------------------
  // Singleplayer games are personal: delete outright (cascades
  // players/moves/results).
  push(sql`
    delete from games where owner_id = ${userId} and is_singleplayer = true
  `);
  // Waiting games the user hosts alone: remove the game.
  for (const gameId of emptyHostGames) {
    push(sql`delete from games where game_id = ${gameId}`);
  }
  // Host transfer in waiting games with other humans.
  for (const t of hostTransfers) {
    push(sql`
      update game_players set team = 'PLAYER_1' where id = ${t.nextPlayerId}
    `);
    push(sql`
      update games set owner_id = ${t.nextUserId}
      where game_id = ${t.gameId} and owner_id = ${userId}
    `);
  }
  // Any other owned games lose the owner link (history stays).
  push(sql`
    update games set owner_id = null where owner_id = ${userId}
  `);
  // Waiting games: drop the player row entirely.
  push(sql`
    delete from game_players gp using games g
    where gp.game_id = g.game_id and gp.user_id = ${userId}
      and g.status = 'waiting'
  `);
  // Active/finished games: anonymize the robot, keep the history.
  push(sql`
    update game_players
    set user_id = null,
        robot_state = jsonb_set(
          robot_state::jsonb, '{name}', ${quotedDeleted}::jsonb
        )::text
    where user_id = ${userId}
  `);
  // Scrub the callsign out of stored execution snapshots/logs.
  push(sql`
    update games
    set execution_log = replace(execution_log, ${quotedName}, ${quotedDeleted})
    where execution_log like ${likeContains(quotedName)} escape ${"\\"}
  `);
  push(sql`
    update turn_results
    set execution_log = replace(execution_log, ${quotedName}, ${quotedDeleted}),
        moves_data = replace(coalesce(moves_data, ''), ${quotedName}, ${quotedDeleted})
    where execution_log like ${likeContains(quotedName)} escape ${"\\"}
       or moves_data like ${likeContains(quotedName)} escape ${"\\"}
  `);
  // Other players' notifications may mention the callsign.
  push(sql`
    update notifications
    set title = replace(title, ${username}, ${DELETED_PLAYER_NAME}),
        message = replace(coalesce(message, ''), ${username}, ${DELETED_PLAYER_NAME}),
        payload = replace(coalesce(payload, ''), ${quotedName}, ${quotedDeleted})
    where user_id <> ${userId}
      and (title like ${likeContains(username)} escape ${"\\"}
        or message like ${likeContains(username)} escape ${"\\"}
        or payload like ${likeContains(quotedName)} escape ${"\\"})
  `);

  // --- Personal rows ----------------------------------------------
  push(sql`delete from notifications where user_id = ${userId}`);
  push(sql`delete from defect_reports where user_id = ${userId}`);
  push(sql`delete from feedback where user_id = ${userId}`);
  if (existing.has("friendships")) {
    push(sql`
      delete from friendships where user_id = ${userId} or friend_id = ${userId}
    `);
  }
  if (existing.has("user_blocks")) {
    push(sql`
      delete from user_blocks where blocker_id = ${userId} or blocked_id = ${userId}
    `);
  }
  if (existing.has("game_presence")) {
    push(sql`delete from game_presence where user_id = ${userId}`);
  }
  if (existing.has("api_tokens")) {
    push(sql`delete from api_tokens where user_id = ${userId}`);
  }
  if (existing.has("user_webhooks")) {
    push(sql`delete from user_webhooks where user_id = ${userId}`);
  }
  if (existing.has("push_subscriptions")) {
    push(sql`delete from push_subscriptions where user_id = ${userId}`);
  }
  if (existing.has("push_preferences")) {
    push(sql`delete from push_preferences where user_id = ${userId}`);
  }
  if (existing.has("email_change_requests")) {
    push(sql`delete from email_change_requests where user_id = ${userId}`);
  }
  if (existing.has("account_invite_codes")) {
    // Codes this account issued die with it; a code it redeemed keeps
    // its record but loses the link to the deleted account.
    push(sql`delete from account_invite_codes where owner_id = ${userId}`);
    push(sql`
      update account_invite_codes set redeemed_by = null where redeemed_by = ${userId}
    `);
  }

  // --- Profile + auth ---------------------------------------------
  push(sql`delete from users where user_id = ${userId}`);
  // Neon Auth rows (BetterAuth schema). Deleting these prevents the
  // same login from resurrecting a fresh profile via auth-sync.
  push(sql`
    delete from neon_auth.session where "userId" = ${userId}::uuid
  `);
  push(sql`
    delete from neon_auth.account where "userId" = ${userId}::uuid
  `);
  push(sql`
    delete from neon_auth.verification where identifier = ${email}
  `);
  push(sql`
    delete from neon_auth."user" where id = ${userId}::uuid
  `);

  await db.batch(statements);
}
