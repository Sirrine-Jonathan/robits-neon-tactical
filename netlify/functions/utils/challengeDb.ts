import { sql } from "drizzle-orm";
import {
  CHALLENGE_TTL_DAYS,
  ChallengeRecordView,
  ChallengeSnapshot,
  normalizeChallengeSource,
} from "../../../src/game/challenge";
import { generatePublicId } from "./publicId";
import { PRODUCTION_ENVIRONMENT } from "./gameEnvironment";

/**
 * Challenge-link persistence (migration drizzle/0010_challenges.sql).
 * Raw SQL like the entitlement/profile-image columns, so declaring
 * the table in db/schema.ts cannot break pre-migration databases.
 * The table is also created idempotently on first use: a deploy
 * that lands before the migration is run by hand still works, and
 * CREATE TABLE IF NOT EXISTS is a no-op afterwards.
 */

let tableReady: Promise<void> | null = null;

export function ensureChallengesTable(db: any): Promise<void> {
  if (!tableReady) {
    tableReady = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS challenges (
          id varchar(16) PRIMARY KEY,
          kind varchar(20) NOT NULL,
          source varchar(20) NOT NULL DEFAULT 'direct',
          challenger_id text NOT NULL,
          challenger_name varchar(255) NOT NULL,
          challenger_is_bot boolean NOT NULL DEFAULT false,
          source_game_id integer,
          target_game_id integer,
          snapshot text NOT NULL,
          status varchar(20) NOT NULL DEFAULT 'open',
          environment varchar(128) NOT NULL DEFAULT 'production',
          accepted_by text,
          accepted_at timestamptz,
          expires_at timestamptz NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        )`);
      // Environment isolation (migration 0011): tables created
      // before it get the column with every existing challenge
      // assigned to production.
      await db.execute(sql`
        ALTER TABLE challenges
        ADD COLUMN IF NOT EXISTS environment varchar(128)
        NOT NULL DEFAULT 'production'`);
      await db.execute(sql`
        UPDATE challenges SET environment = 'production'
        WHERE environment IS NULL OR environment = ''`);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS challenges_environment_idx
        ON challenges (environment, status)`);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS challenges_challenger_idx
        ON challenges (challenger_id, created_at)`);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS challenges_target_game_idx
        ON challenges (target_game_id)`);
      // Idempotent creation: one open challenge per finished source
      // game + challenger + kind (multiplayer), and per identical
      // finished arcade snapshot + challenger. Close pre-fix
      // duplicates (keep earliest) so the unique indexes can land.
      await db.execute(sql`
        UPDATE challenges SET status = 'expired'
        WHERE id IN (
          SELECT id FROM (
            SELECT id, ROW_NUMBER() OVER (
              PARTITION BY challenger_id, kind, source_game_id, environment
              ORDER BY created_at, id) AS rn
            FROM challenges
            WHERE status = 'open' AND source_game_id IS NOT NULL
          ) ranked WHERE rn > 1
        )`);
      await db.execute(sql`
        UPDATE challenges SET status = 'expired'
        WHERE id IN (
          SELECT id FROM (
            SELECT id, ROW_NUMBER() OVER (
              PARTITION BY challenger_id, kind, md5(snapshot), environment
              ORDER BY created_at, id) AS rn
            FROM challenges
            WHERE status = 'open' AND source_game_id IS NULL
          ) ranked WHERE rn > 1
        )`);
      // Pre-0011 unique indexes did not include environment: an
      // identical arcade snapshot challenged in dev would collide
      // with (and return) the production challenge. Replace them
      // with environment-scoped versions.
      await db.execute(sql`
        DROP INDEX IF EXISTS challenges_open_source_unique`);
      await db.execute(sql`
        DROP INDEX IF EXISTS challenges_open_snapshot_unique`);
      await db.execute(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS challenges_open_source_env_unique
        ON challenges (challenger_id, kind, source_game_id, environment)
        WHERE status = 'open' AND source_game_id IS NOT NULL`);
      await db.execute(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS challenges_open_snapshot_env_unique
        ON challenges (challenger_id, kind, md5(snapshot), environment)
        WHERE status = 'open' AND source_game_id IS NULL`);
    })().catch((error) => {
      tableReady = null;
      throw error;
    });
  }
  return tableReady;
}

const rowsOf = (result: any): any[] =>
  Array.isArray(result) ? result : result?.rows ?? [];

export interface ChallengeRow {
  id: string;
  kind: "arcade" | "multiplayer";
  source: string;
  challenger_id: string;
  challenger_name: string;
  challenger_is_bot: boolean;
  source_game_id: number | null;
  target_game_id: number | null;
  snapshot: string;
  status: "open" | "accepted" | "expired";
  environment: string;
  accepted_by: string | null;
  accepted_at: string | null;
  expires_at: string;
  created_at: string;
}

export async function insertChallenge(
  db: any,
  input: {
    kind: "arcade" | "multiplayer";
    source: unknown;
    challengerId: string;
    challengerName: string;
    challengerIsBot?: boolean;
    sourceGameId?: number | null;
    targetGameId?: number | null;
    snapshot: ChallengeSnapshot;
    environment?: string;
  }
): Promise<ChallengeRow> {
  await ensureChallengesTable(db);
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_DAYS * 24 * 3600_000);
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = generatePublicId();
    try {
      const rows = rowsOf(await db.execute(sql`
        INSERT INTO challenges
          (id, kind, source, challenger_id, challenger_name, challenger_is_bot,
           source_game_id, target_game_id, snapshot, status, environment, expires_at)
        VALUES
          (${id}, ${input.kind}, ${normalizeChallengeSource(input.source)},
           ${input.challengerId}, ${input.challengerName},
           ${input.challengerIsBot === true}, ${input.sourceGameId ?? null},
           ${input.targetGameId ?? null}, ${JSON.stringify(input.snapshot)},
           'open', ${input.environment || PRODUCTION_ENVIRONMENT},
           ${expiresAt.toISOString()})
        RETURNING *`));
      return rows[0] as ChallengeRow;
    } catch (error: any) {
      if (!isUniqueViolation(error)) throw error;
      // Idempotency index hit: another request already created the
      // open challenge for this source. Return it instead of a copy.
      const existing = await findOpenChallenge(db, {
        kind: input.kind,
        challengerId: input.challengerId,
        sourceGameId: input.sourceGameId ?? null,
        snapshot: input.snapshot,
        environment: input.environment,
      });
      if (existing) return existing;
      // Otherwise it was a challenge-id collision; retry fresh id.
    }
  }
  throw new Error("Could not allocate a challenge id.");
}

export async function fetchChallenge(db: any, id: string): Promise<ChallengeRow | null> {
  if (!/^[A-Za-z0-9]{8,16}$/.test(id)) return null;
  await ensureChallengesTable(db);
  const rows = rowsOf(await db.execute(sql`
    SELECT * FROM challenges WHERE id = ${id} LIMIT 1`));
  return (rows[0] as ChallengeRow) ?? null;
}

/** Claim a multiplayer challenge for one recipient; false if taken. */
export async function claimChallenge(
  db: any,
  id: string,
  userId: string
): Promise<boolean> {
  const rows = rowsOf(await db.execute(sql`
    UPDATE challenges
    SET status = 'accepted', accepted_by = ${userId}, accepted_at = now()
    WHERE id = ${id} AND status = 'open' AND expires_at > now()
    RETURNING id`));
  return rows.length > 0;
}

/** Record an arcade accept without closing the link for others. */
export async function recordArcadeAccept(db: any, id: string, userId: string): Promise<void> {
  await db.execute(sql`
    UPDATE challenges
    SET accepted_by = COALESCE(accepted_by, ${userId}),
        accepted_at = COALESCE(accepted_at, now())
    WHERE id = ${id}`);
}

export function challengeView(
  row: ChallengeRow,
  viewerId: string | null,
  target?: { publicId?: string | null; status?: string | null; seatsOpen?: number | null }
): ChallengeRecordView {
  let snapshot: ChallengeSnapshot;
  try {
    snapshot = JSON.parse(row.snapshot);
  } catch {
    snapshot = JSON.parse("{}");
  }
  const expired = new Date(row.expires_at).getTime() <= Date.now();
  return {
    id: row.id,
    kind: row.kind,
    source: normalizeChallengeSource(row.source),
    status: expired && row.status === "open" ? "expired" : row.status,
    expiresAt: new Date(row.expires_at).toISOString(),
    createdAt: new Date(row.created_at).toISOString(),
    snapshot,
    targetGamePublicId: target?.publicId ?? null,
    targetGameStatus: target?.status ?? null,
    seatsOpen: target?.seatsOpen ?? null,
    acceptedByYou: !!viewerId && row.accepted_by === viewerId,
    isYours: !!viewerId && row.challenger_id === viewerId,
  };
}

/** True for Postgres unique violations, including drizzle-wrapped. */
export function isUniqueViolation(error: any): boolean {
  let current = error;
  for (let depth = 0; current && depth < 5; depth++) {
    if (current.code === "23505") return true;
    if (typeof current.message === "string" &&
        /unique constraint|duplicate key/i.test(current.message)) return true;
    current = current.cause;
  }
  return false;
}

/**
 * The still-open challenge for this source, if one exists.
 * Multiplayer keys on the finished source game; arcade (no source
 * game row) keys on the identical finished snapshot.
 */
export async function findOpenChallenge(
  db: any,
  input: {
    kind: "arcade" | "multiplayer";
    challengerId: string;
    sourceGameId?: number | null;
    snapshot?: ChallengeSnapshot;
    environment?: string;
  }
): Promise<ChallengeRow | null> {
  await ensureChallengesTable(db);
  const environment = input.environment || PRODUCTION_ENVIRONMENT;
  const rows = input.sourceGameId != null
    ? rowsOf(await db.execute(sql`
        SELECT * FROM challenges
        WHERE challenger_id = ${input.challengerId}
          AND kind = ${input.kind}
          AND source_game_id = ${input.sourceGameId}
          AND environment = ${environment}
          AND status = 'open' AND expires_at > now()
        ORDER BY created_at, id LIMIT 1`))
    : rowsOf(await db.execute(sql`
        SELECT * FROM challenges
        WHERE challenger_id = ${input.challengerId}
          AND kind = ${input.kind}
          AND source_game_id IS NULL
          AND snapshot = ${JSON.stringify(input.snapshot)}
          AND environment = ${environment}
          AND status = 'open' AND expires_at > now()
        ORDER BY created_at, id LIMIT 1`));
  return (rows[0] as ChallengeRow) ?? null;
}

/** Close a challenge whose waiting match is gone, so a fresh one can be made. */
export async function expireChallenge(db: any, id: string): Promise<void> {
  await db.execute(sql`
    UPDATE challenges SET status = 'expired'
    WHERE id = ${id} AND status = 'open'`);
}
