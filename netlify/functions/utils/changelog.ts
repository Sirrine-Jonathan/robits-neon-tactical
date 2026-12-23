import { sql } from "drizzle-orm";
import {
  CURRENT_CHANGELOG_VERSION,
  clampChangelogVersionToMark,
} from "../../../src/changelog";

/**
 * Server side of the What's new modal (migration
 * drizzle/0012_changelog.sql).
 *
 * users.last_seen_changelog_version is read/written with raw SQL,
 * like the entitlement and profile-image columns, so declaring it
 * in db/schema.ts cannot break every select() from users before
 * the migration runs. The column is also added idempotently on
 * first use, so a deploy landing before the migration still
 * works; running the migration explicitly is the auditable path.
 *
 * NULL means the account predates the feature: the client shows
 * only the newest entry once, then dismissal stamps the version.
 * New accounts are stamped current at creation in auth-sync.
 */

const rowsOf = (result: any): any[] =>
  Array.isArray(result) ? result : result?.rows ?? [];

let columnReady: Promise<void> | null = null;

export function ensureChangelogColumn(db: any): Promise<void> {
  if (!columnReady) {
    columnReady = (async () => {
      await db.execute(sql`
        ALTER TABLE users
        ADD COLUMN IF NOT EXISTS last_seen_changelog_version integer`);
    })().catch((error) => {
      columnReady = null;
      throw error;
    });
  }
  return columnReady;
}

/** Test hook: forget the cached ensure so a fake db can re-run it. */
export function resetChangelogColumnCacheForTests(): void {
  columnReady = null;
}

export async function fetchLastSeenChangelogVersion(
  db: any,
  userId: string
): Promise<number | null> {
  await ensureChangelogColumn(db);
  const rows = rowsOf(
    await db.execute(sql`
      select last_seen_changelog_version from users
      where user_id = ${userId} limit 1
    `)
  );
  const value = rows[0]?.last_seen_changelog_version;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Record a dismissal. Only ever moves forward (GREATEST) and only
 * up to the version the player saw, clamped to the deployed
 * version, so a stale tab or a forged value cannot skip a future
 * announcement. Returns the recorded version, or null when the
 * requested version was unusable or the user row is gone.
 */
export async function markChangelogSeen(
  db: any,
  userId: string,
  requestedVersion: unknown
): Promise<number | null> {
  const version = clampChangelogVersionToMark(requestedVersion);
  if (version === null) return null;
  await ensureChangelogColumn(db);
  const rows = rowsOf(
    await db.execute(sql`
      update users
      set last_seen_changelog_version =
            greatest(coalesce(last_seen_changelog_version, 0), ${version}),
          updated_at = now()
      where user_id = ${userId}
      returning last_seen_changelog_version
    `)
  );
  const recorded = rows[0]?.last_seen_changelog_version;
  return typeof recorded === "number" ? recorded : null;
}

/**
 * Called from auth-sync when a brand-new users row is created:
 * stamp the current version so the account never sees
 * announcements for releases that predate it.
 */
export async function markNewAccountChangelogSeen(
  db: any,
  userId: string
): Promise<number> {
  const recorded = await markChangelogSeen(
    db,
    userId,
    CURRENT_CHANGELOG_VERSION
  );
  return recorded ?? CURRENT_CHANGELOG_VERSION;
}
