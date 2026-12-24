-- Challenge links (migration 0010): finished matches become
-- shareable /challenge/<id> links. Arcade challenges clone the
-- stored snapshot setup with the challenger's score as the target;
-- multiplayer challenges point at a waiting game with the
-- challenger seated and labeled bots filling all but one seat.
-- Run in the Neon SQL editor (or psql) against the robits database.
-- The functions also create this table idempotently on first use
-- (netlify/functions/utils/challengeDb.ts), so a deploy that lands
-- before this migration still works; running it explicitly is the
-- auditable path.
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
  accepted_by text,
  accepted_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS challenges_challenger_idx ON challenges (challenger_id, created_at);
CREATE INDEX IF NOT EXISTS challenges_target_game_idx ON challenges (target_game_id);
CREATE INDEX IF NOT EXISTS challenges_expires_idx ON challenges (expires_at);
-- Idempotent creation (fix after PR #200): one open challenge per
-- challenger + kind + finished source game, or per identical arcade
-- snapshot. The functions also create these on first use after
-- closing any pre-fix duplicates.
CREATE UNIQUE INDEX IF NOT EXISTS challenges_open_source_unique
  ON challenges (challenger_id, kind, source_game_id)
  WHERE status = 'open' AND source_game_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS challenges_open_snapshot_unique
  ON challenges (challenger_id, kind, md5(snapshot))
  WHERE status = 'open' AND source_game_id IS NULL;
