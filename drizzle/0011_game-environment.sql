-- Per-environment multiplayer isolation (migration 0011).
--
-- Accounts stay shared across production / dev / deploy previews,
-- but games do not: mechanics can differ between deploys, so every
-- game and challenge is stamped server-side with the environment it
-- was created in ('production', 'dev', 'preview:<host>', 'local',
-- 'other:<host>'; see netlify/functions/utils/gameEnvironment.ts)
-- and every multiplayer API only lists/joins/plays rows stamped
-- with its own environment.
--
-- Backcompat: the column default assigns every pre-existing game
-- and challenge to 'production', which is where they were created
-- (dev/preview games created before this migration are the one
-- exception: they also land in 'production' and simply age out via
-- the normal stale-game cleanup; they cannot be told apart after
-- the fact).
--
-- Run in the Neon SQL editor (or psql) against the robits database.
-- The functions also add these columns idempotently on first use
-- (ensureGameEnvironmentColumn / ensureChallengesTable), so a
-- deploy that lands before this migration still works; running it
-- explicitly is the auditable path. Safe to run more than once.
ALTER TABLE games
  ADD COLUMN IF NOT EXISTS environment varchar(128)
  NOT NULL DEFAULT 'production';
UPDATE games SET environment = 'production'
  WHERE environment IS NULL OR environment = '';
CREATE INDEX IF NOT EXISTS games_environment_status_idx
  ON games (environment, status);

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
);
ALTER TABLE challenges
  ADD COLUMN IF NOT EXISTS environment varchar(128)
  NOT NULL DEFAULT 'production';
UPDATE challenges SET environment = 'production'
  WHERE environment IS NULL OR environment = '';
CREATE INDEX IF NOT EXISTS challenges_environment_idx
  ON challenges (environment, status);
-- Idempotency indexes gain the environment dimension (see
-- challengeDb.ts): the same finished arcade snapshot challenged in
-- two environments is two challenges, not a collision.
DROP INDEX IF EXISTS challenges_open_source_unique;
DROP INDEX IF EXISTS challenges_open_snapshot_unique;
CREATE UNIQUE INDEX IF NOT EXISTS challenges_open_source_env_unique
  ON challenges (challenger_id, kind, source_game_id, environment)
  WHERE status = 'open' AND source_game_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS challenges_open_snapshot_env_unique
  ON challenges (challenger_id, kind, md5(snapshot), environment)
  WHERE status = 'open' AND source_game_id IS NULL;

-- Push subscriptions are per-origin in the browser but were stored
-- without one; stamp the environment a device subscribed from so a
-- dev/preview invite push is not delivered to a production install
-- (where the game link would not resolve). Existing subscriptions
-- default to 'production' and re-stamp the next time that device
-- re-subscribes or toggles push in another environment. Guarded:
-- push tables may not exist yet on a database that never ran 0005.
DO $$
BEGIN
  IF to_regclass('public.push_subscriptions') IS NOT NULL THEN
    ALTER TABLE push_subscriptions
      ADD COLUMN IF NOT EXISTS environment varchar(128)
      NOT NULL DEFAULT 'production';
  END IF;
END $$;
