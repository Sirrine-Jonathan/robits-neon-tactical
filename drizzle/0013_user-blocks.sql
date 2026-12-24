-- User blocking (migration 0013): one-directional storage,
-- symmetric effect. Neither side sees the other's joinable games,
-- search results, friend/recent-opponent lists, or full profile,
-- and neither can join, invite, friend, rematch, or accept a
-- challenge involving the other. Games both already joined stay
-- playable. Run in the Neon SQL editor (or psql) against the
-- robits database. The functions also create this table
-- idempotently on first use (netlify/functions/utils/blocks.ts),
-- so a deploy that lands before this migration still works;
-- running it explicitly is the auditable path.
CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_id text NOT NULL,
  blocked_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx
  ON user_blocks (blocked_id);
