-- Web Push subscriptions + per-user notification preferences.
-- Safe to run before or after deploy: push code no-ops / returns
-- 503 until these tables exist, and in-app notifications remain
-- the source of truth either way.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id serial PRIMARY KEY,
  user_id text NOT NULL,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx
  ON push_subscriptions (user_id);

CREATE TABLE IF NOT EXISTS push_preferences (
  user_id text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT true,
  prefs jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
