import { sql } from "drizzle-orm";

/**
 * Profile-image columns (users.avatar_key / pattern_key /
 * pattern_preset, migration drizzle/0001_profile-images.sql) are
 * accessed with raw SQL instead of the Drizzle schema so the app
 * works before the migration runs: declaring them in db/schema.ts
 * would make every select() from users fail pre-migration.
 *
 * Reads fall back to empty values and writes report `false` when
 * the columns are absent (Postgres 42703). Preset patterns then
 * live in the client's localStorage until the migration lands and
 * the client re-syncs. Any other database error still throws.
 */
export interface ProfileImageColumns {
  avatarKey: string | null;
  patternKey: string | null;
  patternPreset: string | null;
}

const EMPTY: ProfileImageColumns = {
  avatarKey: null,
  patternKey: null,
  patternPreset: null,
};

export function isMissingProfileImageColumnError(error: any): boolean {
  const code = error?.code ?? error?.cause?.code;
  if (code === "42703") return true;
  const message = String(error?.message ?? error?.cause?.message ?? "");
  return (
    /avatar_key|pattern_key|pattern_preset/.test(message) &&
    /does not exist|undefined column/i.test(message)
  );
}

export async function fetchProfileImageColumns(
  db: any,
  userIds: string[]
): Promise<{ byUser: Map<string, ProfileImageColumns>; available: boolean }> {
  const byUser = new Map<string, ProfileImageColumns>();
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length === 0) return { byUser, available: true };
  try {
    const result: any = await db.execute(sql`
      select user_id, avatar_key, pattern_key, pattern_preset
      from users
      where user_id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
    `);
    // neon-http returns { rows: [...] }, not a bare array.
    const rows: any[] = Array.isArray(result) ? result : result?.rows ?? [];
    for (const row of rows ?? []) {
      byUser.set(row.user_id, {
        avatarKey: row.avatar_key ?? null,
        patternKey: row.pattern_key ?? null,
        patternPreset: row.pattern_preset ?? null,
      });
    }
    return { byUser, available: true };
  } catch (error) {
    if (isMissingProfileImageColumnError(error)) {
      return { byUser, available: false };
    }
    throw error;
  }
}

/** Returns false (instead of throwing) when columns are absent. */
export async function updateProfileImageColumns(
  db: any,
  userId: string,
  updates: Partial<ProfileImageColumns>
): Promise<boolean> {
  const sets: any[] = [sql`updated_at = now()`];
  if ("avatarKey" in updates) sets.push(sql`avatar_key = ${updates.avatarKey ?? null}`);
  if ("patternKey" in updates) sets.push(sql`pattern_key = ${updates.patternKey ?? null}`);
  if ("patternPreset" in updates) sets.push(sql`pattern_preset = ${updates.patternPreset ?? null}`);
  try {
    await db.execute(sql`
      update users set ${sql.join(sets, sql`, `)} where user_id = ${userId}
    `);
    return true;
  } catch (error) {
    if (isMissingProfileImageColumnError(error)) return false;
    throw error;
  }
}

export { EMPTY as EMPTY_PROFILE_IMAGE_COLUMNS };

/** Ship shape column (users.robot_shape, migration 0002_robot-shape.sql).
 * Queried separately so its absence never breaks profile images. */
export async function fetchRobotShapes(
  db: any,
  userIds: string[]
): Promise<Map<string, string | null>> {
  const byUser = new Map<string, string | null>();
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length === 0) return byUser;
  try {
    const result: any = await db.execute(sql`
      select user_id, robot_shape from users
      where user_id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
    `);
    const rows: any[] = Array.isArray(result) ? result : result?.rows ?? [];
    for (const row of rows) byUser.set(row.user_id, row.robot_shape ?? null);
  } catch (error: any) {
    const code = error?.code ?? error?.cause?.code;
    const message = String(error?.message ?? error?.cause?.message ?? "");
    if (code !== "42703" && !/robot_shape/.test(message)) throw error;
  }
  return byUser;
}

export async function updateRobotShape(
  db: any,
  userId: string,
  shapeId: string | null
): Promise<boolean> {
  try {
    await db.execute(sql`
      update users set robot_shape = ${shapeId}, updated_at = now()
      where user_id = ${userId}
    `);
    return true;
  } catch (error: any) {
    const code = error?.code ?? error?.cause?.code;
    const message = String(error?.message ?? error?.cause?.message ?? "");
    if (code === "42703" || /robot_shape/.test(message)) return false;
    throw error;
  }
}

/** Pattern style columns (users.pattern_scale/bg/fg, migration
 * 0006_pattern-style.sql). Separate tolerant queries like robot_shape. */
export interface PatternStyleColumns {
  patternScale: number | null;
  patternBg: string | null;
  patternFg: string | null;
}
const STYLE_EMPTY: PatternStyleColumns = { patternScale: null, patternBg: null, patternFg: null };
const isStyleMissing = (error: any) => {
  const code = error?.code ?? error?.cause?.code;
  const message = String(error?.message ?? error?.cause?.message ?? "");
  return code === "42703" || /pattern_scale|pattern_bg|pattern_fg/.test(message);
};
export async function fetchPatternStyles(
  db: any, userIds: string[]
): Promise<Map<string, PatternStyleColumns>> {
  const byUser = new Map<string, PatternStyleColumns>();
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length === 0) return byUser;
  try {
    const result: any = await db.execute(sql`
      select user_id, pattern_scale, pattern_bg, pattern_fg from users
      where user_id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
    `);
    const rows: any[] = Array.isArray(result) ? result : result?.rows ?? [];
    for (const row of rows) byUser.set(row.user_id, {
      patternScale: row.pattern_scale ?? null,
      patternBg: row.pattern_bg ?? null,
      patternFg: row.pattern_fg ?? null,
    });
  } catch (error: any) {
    if (!isStyleMissing(error)) throw error;
  }
  return byUser;
}
export async function updatePatternStyle(
  db: any, userId: string, style: PatternStyleColumns
): Promise<boolean> {
  try {
    await db.execute(sql`
      update users set pattern_scale = ${style.patternScale},
        pattern_bg = ${style.patternBg}, pattern_fg = ${style.patternFg},
        updated_at = now()
      where user_id = ${userId}
    `);
    return true;
  } catch (error: any) {
    if (isStyleMissing(error)) return false;
    throw error;
  }
}
export { STYLE_EMPTY as EMPTY_PATTERN_STYLE };

/** Full robot appearance for one user, with column availability.
 * available=false means an appearance migration has not run on
 * this database, so the client's device copy must stand instead
 * of being overwritten with nulls. */
export interface RobotAppearanceColumns {
  patternPreset: string | null;
  robotShape: string | null;
  patternScale: number | null;
  patternBg: string | null;
  patternFg: string | null;
}
export async function fetchRobotAppearance(
  db: any,
  userId: string
): Promise<{ appearance: RobotAppearanceColumns; available: boolean }> {
  const empty: RobotAppearanceColumns = {
    patternPreset: null, robotShape: null,
    patternScale: null, patternBg: null, patternFg: null,
  };
  try {
    const result: any = await db.execute(sql`
      select pattern_preset, robot_shape, pattern_scale, pattern_bg, pattern_fg
      from users where user_id = ${userId} limit 1
    `);
    const rows: any[] = Array.isArray(result) ? result : result?.rows ?? [];
    const row = rows[0];
    if (!row) return { appearance: empty, available: true };
    return {
      available: true,
      appearance: {
        patternPreset: row.pattern_preset ?? null,
        robotShape: row.robot_shape ?? null,
        patternScale: row.pattern_scale ?? null,
        patternBg: row.pattern_bg ?? null,
        patternFg: row.pattern_fg ?? null,
      },
    };
  } catch (error: any) {
    const code = error?.code ?? error?.cause?.code;
    const message = String(error?.message ?? error?.cause?.message ?? "");
    if (
      code === "42703" ||
      /pattern_preset|robot_shape|pattern_scale|pattern_bg|pattern_fg/.test(message)
    ) {
      return { appearance: empty, available: false };
    }
    throw error;
  }
}
