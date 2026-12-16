-- Per-user outbound webhook (one per user). Run manually against Neon.
CREATE TABLE IF NOT EXISTS user_webhooks (
  user_id text PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  url text NOT NULL,
  secret text NOT NULL,
  events jsonb NOT NULL DEFAULT '[]'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
