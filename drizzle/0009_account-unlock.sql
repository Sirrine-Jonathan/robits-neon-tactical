-- Account unlock (migration 0009): one-time $1.99 Stripe unlock for
-- multiplayer/friends/customization; arcade + tutorial stay free.
-- Run in the Neon SQL editor (or psql) against the robits database
-- BEFORE setting ACCOUNT_UNLOCK_ENABLED=true / VITE_ACCOUNT_UNLOCK_ENABLED=true.
-- Existing accounts are grandfathered below; accounts created after the
-- gate is enabled start locked (account_unlocked defaults to false).
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_unlocked boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS unlock_source varchar(20);
ALTER TABLE users ADD COLUMN IF NOT EXISTS unlocked_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS unlock_revoked_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_customer_id text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_payment_intent_id text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_checkout_session_id text;

-- Grandfather every account that exists when this migration runs.
UPDATE users
SET account_unlocked = true,
    unlock_source = 'grandfathered',
    unlocked_at = COALESCE(unlocked_at, now())
WHERE account_unlocked = false AND unlock_source IS NULL;

-- Unique, single-use friend invite codes. Only SHA-256 hashes are
-- stored; plaintext is shown to the owner once at issue time.
CREATE TABLE IF NOT EXISTS account_invite_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  code_hash text NOT NULL UNIQUE,
  code_last4 varchar(4) NOT NULL,
  redeemed_by text,
  redeemed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS account_invite_codes_owner_idx ON account_invite_codes (owner_id);

-- Stripe webhook idempotency ledger (one row per delivered event id).
CREATE TABLE IF NOT EXISTS stripe_unlock_events (
  event_id text PRIMARY KEY,
  type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);
