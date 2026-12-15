-- Email game-update opt-in. Default off: nobody gets update email
-- unless they turn it on, and senders must also require a verified
-- address (verification state lives in Neon Auth, not here).
-- Code reads/writes this column via raw SQL with a pre-migration
-- fallback, so this can run before or after the app deploy.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_updates_enabled" boolean DEFAULT false NOT NULL;
