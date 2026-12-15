-- Pending email-change requests for Robits' own change flow
-- (Neon Managed Auth does not expose Better Auth changeEmail).
-- Codes are stored hashed, expire in 10 minutes, attempt-limited.
-- Safe to run before or after deploy: the change-email function
-- returns 503 until this table exists.
CREATE TABLE IF NOT EXISTS email_change_requests (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  new_email varchar(255) NOT NULL,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz
);
CREATE INDEX IF NOT EXISTS email_change_requests_user_idx
  ON email_change_requests (user_id, created_at DESC);
