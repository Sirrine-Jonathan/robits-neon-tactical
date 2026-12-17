-- Presence leases (migration 0008): suppress redundant push
-- notifications for players already visibly viewing the game.
CREATE TABLE IF NOT EXISTS game_presence (
  user_id text NOT NULL,
  game_id integer NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, game_id)
);
