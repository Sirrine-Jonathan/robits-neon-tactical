-- Profile images: S3 object keys (robits/<userId>/...) + preset pattern id.
-- Hand-trimmed from drizzle-kit output: the generated file also contained
-- pre-existing schema drift (friendships, games.public_id,
-- users.username_changed_at, notifications.is_read) that already exists
-- in the databases via earlier pushes; only the new columns belong here.
ALTER TABLE "users" ADD COLUMN "avatar_key" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "pattern_key" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "pattern_preset" varchar(64);
