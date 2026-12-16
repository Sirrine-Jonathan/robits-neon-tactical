-- Personal API tokens for headless bots (migration 0007).
-- Run in the Neon SQL editor (or psql) against the robits database.
-- Tokens are stored only as SHA-256 hashes; the plaintext is shown
-- once at creation and never stored.
CREATE TABLE IF NOT EXISTS api_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  name text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  scopes text NOT NULL DEFAULT 'read,play',
  expires_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS api_tokens_user_idx ON api_tokens (user_id);
