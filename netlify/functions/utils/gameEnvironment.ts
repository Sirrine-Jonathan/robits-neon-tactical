import { inArray, sql } from "drizzle-orm";
import * as schema from "../../../db/schema";

/**
 * Per-environment multiplayer isolation.
 *
 * Accounts are shared across production / dev / deploy previews,
 * but games are not: mechanics can differ between deploys, so a
 * match created in one environment must never be listed, joined,
 * started, played, invited into, challenged from, or bot-tended
 * from another. Every game (and challenge) row carries an
 * `environment` stamp written server-side at creation:
 *
 *   production          robits.fun, www.robits.fun, robits.netlify.app
 *   dev                 dev--robits.netlify.app
 *   preview:<host>      every other *--robits.netlify.app deploy
 *                       (deploy previews, branch deploys, unique
 *                       deploy URLs), isolated per host so two
 *                       previews with different mechanics never mix
 *   local               localhost / 127.0.0.1 / ::1 (netlify dev)
 *   other:<host>        any other Host, isolated per host
 *
 * Derivation is server-side only: the routed request Host when it
 * is a Robits/local host (Netlify routes by Host, so naming the
 * production host reaches the production deploy and its mechanics;
 * a stale APP_URL must not relabel a preview as production), else
 * APP_URL when it names a Robits/local host, else the unknown Host
 * isolated as other:<host>, else production (scheduled functions
 * run on the production deploy and have no request Host; legacy
 * rows predate the column and are production). Client-supplied
 * environment values in bodies, query strings, or other headers
 * are never read.
 */

export const PRODUCTION_ENVIRONMENT = "production";
export const DEV_ENVIRONMENT = "dev";
export const LOCAL_ENVIRONMENT = "local";

const ROBITS_DEPLOY_SUFFIX = "--robits.netlify.app";

/** Lowercase hostname without port/trailing dot, or null if unusable. */
export function normalizeHost(host: string | null | undefined): string | null {
  if (!host) return null;
  let value = host.trim().toLowerCase();
  if (!value) return null;
  if (value.startsWith("[")) {
    // [::1] or [::1]:8888
    const close = value.indexOf("]");
    if (close === -1) return null;
    value = value.slice(1, close);
  } else if ((value.match(/:/g) || []).length === 1) {
    value = value.split(":")[0];
  }
  value = value.replace(/\.$/, "");
  if (!value || /[\s/\\@]/.test(value)) return null;
  return value;
}

/**
 * Environment for a Robits/local host, or null for any other host.
 * Unknown hosts are handled by resolveGameEnvironment so this
 * stays a strict allowlist check.
 */
export function environmentForHost(host: string | null | undefined): string | null {
  const hostname = normalizeHost(host);
  if (!hostname) return null;
  if (
    hostname === "robits.fun" ||
    hostname === "www.robits.fun" ||
    hostname === "robits.netlify.app"
  ) {
    return PRODUCTION_ENVIRONMENT;
  }
  if (hostname === `dev${ROBITS_DEPLOY_SUFFIX}`) return DEV_ENVIRONMENT;
  if (hostname.endsWith(ROBITS_DEPLOY_SUFFIX)) return `preview:${hostname}`;
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "127.0.0.1" ||
    hostname === "::1"
  ) {
    return LOCAL_ENVIRONMENT;
  }
  return null;
}

export function environmentForUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return environmentForHost(new URL(url).hostname);
  } catch {
    return null;
  }
}

type HeaderBag = Record<string, string | undefined> | null | undefined;

/**
 * Resolve the environment for one request. Accepts the Netlify
 * event, its headers, or nothing (scheduled/background work).
 * Only the Host header is consulted; no other client input can
 * steer the result.
 */
export function resolveGameEnvironment(
  eventOrHeaders?: { headers?: HeaderBag } | HeaderBag,
  env: Record<string, string | undefined> = process.env
): string {
  const headers: HeaderBag =
    eventOrHeaders && typeof eventOrHeaders === "object" && "headers" in eventOrHeaders
      ? (eventOrHeaders as { headers?: HeaderBag }).headers
      : (eventOrHeaders as HeaderBag);
  const host = headers?.host || headers?.Host;
  const fromHost = environmentForHost(host);
  if (fromHost) return fromHost;
  const fromAppUrl = environmentForUrl(env.APP_URL);
  if (fromAppUrl) return fromAppUrl;
  const unknownHost = normalizeHost(host);
  if (unknownHost) return `other:${unknownHost}`;
  return PRODUCTION_ENVIRONMENT;
}

/** Stamp on a stored row; legacy rows without one are production. */
export function gameEnvironmentOf(
  row: { environment?: string | null } | null | undefined
): string {
  const value = row?.environment?.trim();
  return value ? value : PRODUCTION_ENVIRONMENT;
}

export function isInEnvironment(
  row: { environment?: string | null } | null | undefined,
  environment: string
): boolean {
  return gameEnvironmentOf(row) === environment;
}

/**
 * Cross-environment games answer exactly like missing games: the
 * caller learns nothing about matches in other environments and
 * cannot act on them by id/publicId.
 */
export function gameNotInEnvironmentResponse(headers: Record<string, string> = {}) {
  return {
    statusCode: 404,
    body: JSON.stringify({ message: "Game not found." }),
    headers: { "Content-Type": "application/json", ...headers },
  };
}

let columnReady: Promise<void> | null = null;

/**
 * Idempotent pre-migration safety, same pattern as challenges:
 * migration drizzle/0011_game-environment.sql is the auditable
 * path, but a deploy landing first still works. Existing rows get
 * the column default, which assigns every pre-existing game to
 * production. Cached per warm function instance; a failure clears
 * the cache so the next request retries instead of wedging.
 */
export function ensureGameEnvironmentColumn(db: any): Promise<void> {
  if (!columnReady) {
    columnReady = (async () => {
      await db.execute(sql`
        ALTER TABLE games
        ADD COLUMN IF NOT EXISTS environment varchar(128)
        NOT NULL DEFAULT 'production'`);
      await db.execute(sql`
        UPDATE games SET environment = 'production'
        WHERE environment IS NULL OR environment = ''`);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS games_environment_status_idx
        ON games (environment, status)`);
    })().catch((error) => {
      columnReady = null;
      throw error;
    });
  }
  return columnReady;
}

/** Test hook: forget the cached ensure so a fake db can re-run it. */
export function resetGameEnvironmentColumnCacheForTests(): void {
  columnReady = null;
}

/**
 * Environment stamped into a notification payload, or null for
 * account-level notifications (friend adds) that show everywhere.
 * Legacy game notifications carry no stamp; callers fall back to
 * the referenced game's environment (production if it is gone).
 */
export function notificationPayloadEnvironment(
  payload: string | null | undefined
): { environment: string | null; gameId: number | null } {
  try {
    const parsed = JSON.parse(payload || "{}");
    const environment =
      typeof parsed?.environment === "string" && parsed.environment
        ? parsed.environment
        : null;
    const gameId = Number(parsed?.gameId);
    return { environment, gameId: Number.isFinite(gameId) && gameId > 0 ? gameId : null };
  } catch {
    return { environment: null, gameId: null };
  }
}

/**
 * Keep only notifications visible in `environment`: game
 * notifications stamped with it, legacy unstamped game
 * notifications whose game belongs to it (production if the game
 * is gone, matching the legacy-row default), and account-level
 * notifications with no game, which show everywhere because the
 * account itself is shared.
 */
export async function filterNotificationsForEnvironment<T extends { payload?: string | null }>(
  db: any,
  notifications: T[],
  environment: string
): Promise<T[]> {
  const parsed = notifications.map((n) => notificationPayloadEnvironment(n.payload));
  const legacyGameIds = [
    ...new Set(
      parsed
        .filter((p) => !p.environment && p.gameId != null)
        .map((p) => p.gameId as number)
    ),
  ];
  const gameEnvironments = new Map<number, string>();
  if (legacyGameIds.length > 0) {
    await ensureGameEnvironmentColumn(db);
    const rows = await db
      .select({ gameId: schema.games.gameId, environment: schema.games.environment })
      .from(schema.games)
      .where(inArray(schema.games.gameId, legacyGameIds));
    for (const row of rows) gameEnvironments.set(row.gameId, gameEnvironmentOf(row));
  }
  return notifications.filter((_, i) => {
    const p = parsed[i];
    if (p.environment) return p.environment === environment;
    if (p.gameId == null) return true;
    return (gameEnvironments.get(p.gameId) ?? PRODUCTION_ENVIRONMENT) === environment;
  });
}
