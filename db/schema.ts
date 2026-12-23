import {
  pgTable,
  serial,
  varchar,
  text,
  boolean,
  timestamp,
  unique,
  integer,
  primaryKey,
} from "drizzle-orm/pg-core";

/**
 * The `users` table stores user profile information linked to Neon Auth.
 * Authentication (password, verification) is handled by Neon.
 */
export const users = pgTable(
  "users",
  {
    // Neon Auth User ID (UUID string)
    userId: text("user_id").primaryKey(),
    username: varchar("username", { length: 255 }).notNull(),
    // Last username change; null = never changed (first change is free).
    // Cooldown enforced server-side in change-username.ts (10 days).
    usernameChangedAt: timestamp("username_changed_at", { withTimezone: true }),
    email: varchar("email", { length: 255 }).notNull(),

    // NOTE: profile-image columns (avatar_key, pattern_key,
    // pattern_preset, migration drizzle/0001_profile-images.sql) are
    // deliberately NOT declared here yet. Declaring them would make
    // every select() from users fail on databases where the migration
    // has not run. They are read/written via raw SQL with a
    // missing-column fallback in
    // netlify/functions/utils/profileImagesDb.ts. Once the migration
    // is applied everywhere, fold them back into this table.

    // NOTE: account-unlock columns (account_unlocked, unlock_source,
    // unlocked_at, unlock_revoked_at, stripe_* ids, migration
    // drizzle/0009_account-unlock.sql) are deliberately NOT declared
    // here yet, for the same pre-migration reason as the profile-image
    // columns above. They are read/written via raw SQL in
    // netlify/functions/utils/entitlement.ts.

    // NOTE: last_seen_changelog_version (migration
    // drizzle/0012_changelog.sql) is likewise NOT declared here:
    // raw SQL in netlify/functions/utils/changelog.ts, added
    // idempotently on first use. NULL = account predates the
    // What's new modal; new accounts are stamped current.

    // Subscription/Premium status
    isPremiumUser: boolean("is_premium_user").default(false).notNull(),
    premiumExpiresAt: timestamp("premium_expires_at", { withTimezone: true }),

    // Timestamps
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => ({
    uniqueEmail: unique("unique_email").on(table.email),
    uniqueUsername: unique("unique_username").on(table.username),
  })
);

/**
 * The `games` table tracks the global state of a multiplayer match.
 */
export const games = pgTable("games", {
  gameId: serial("game_id").primaryKey(),
  // Unguessable public identifier used in shareable URLs
  // (/game/<publicId>). Numeric PK stays internal; legacy
  // /game/<number> links still resolve. Null on pre-existing rows
  // until lazily backfilled on first read.
  publicId: varchar("public_id", { length: 16 }).unique(),
  // Thematic identifier name (e.g., "Heavenly Freakazoids")
  name: varchar("name", { length: 255 }).unique(),
  // Status: 'waiting' (for players), 'active' (in progress), 'completed', 'cancelled'
  status: varchar("status", { length: 50 }).notNull().default("waiting"),
  isSingleplayer: boolean("is_singleplayer").default(false).notNull(),
  // Environment isolation (migration drizzle/0011_game-environment.sql):
  // 'production' | 'dev' | 'preview:<host>' | 'local' | 'other:<host>'.
  // Stamped server-side from the routed Host/APP_URL at creation
  // (netlify/functions/utils/gameEnvironment.ts); accounts are shared
  // across environments, games are not. Pre-existing rows default to
  // 'production'. The column is also added idempotently on first use
  // (ensureGameEnvironmentColumn) so a deploy before the migration
  // still works.
  environment: varchar("environment", { length: 128 }).notNull().default("production"),
  ownerId: text("owner_id").references(() => users.userId), // For singleplayer games
  currentTurn: integer("current_turn").notNull().default(1),
  // JSON string storing board configuration (walls, coins, hazards) and game rules
  settings: text("settings").default("{}").notNull(),
  // JSON string: Array of state snapshots for the last turn's execution
  executionLog: text("execution_log"),
  lastTurnAt: timestamp("last_turn_at", { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * The `game_players` table links users to games and stores their specific robot state.
 */
export const gamePlayers = pgTable("game_players", {
  id: serial("id").primaryKey(),
  gameId: integer("game_id").references(() => games.gameId, { onDelete: "cascade" }).notNull(),
  userId: text("user_id").references(() => users.userId), // Null for bots
  
  // 'PLAYER' or 'ENEMY' (though mostly PLAYER for this table)
  team: varchar("team", { length: 20 }).default("PLAYER").notNull(),
  
  // JSON string: { position: {x,y}, facing: 0-3, hp: 100, coins: 0, color: '...' }
  robotState: text("robot_state").notNull(),
  
  joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * The `game_moves` table records the planned commands for a specific turn.
 * Once all players in a game have locked moves for the current turn, execution begins.
 */
export const gameMoves = pgTable("game_moves", {
  id: serial("id").primaryKey(),
  gameId: integer("game_id").references(() => games.gameId, { onDelete: "cascade" }).notNull(),
  playerId: integer("player_id").references(() => gamePlayers.id, { onDelete: "cascade" }).notNull(),
  
  turnNumber: integer("turn_number").notNull(),
  
  // JSON string: Array of Command objects or CommandTypes
  moves: text("moves").notNull(),
  
  lockedAt: timestamp("locked_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * The `turn_results` table stores the execution log for every turn of a game.
 */
export const turnResults = pgTable("turn_results", {
  id: serial("id").primaryKey(),
  gameId: integer("game_id").references(() => games.gameId, { onDelete: "cascade" }).notNull(),
  turnNumber: integer("turn_number").notNull(),
  
  // JSON string: The full execution log (snapshots) for this turn
  executionLog: text("execution_log").notNull(),
  
  // JSON string: The moves submitted by each player for this turn, in execution order
  movesData: text("moves_data"),
  
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * The `notifications` table stores alerts and invites for users.
 */
export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: text("user_id").references(() => users.userId, { onDelete: "cascade" }).notNull(),
  // Type of notification: 'invite', 'game_start', 'turn_execution', 'move_reminder'
  type: varchar("type", { length: 50 }).notNull(),
  title: text("title").notNull(),
  message: text("message"),
  // JSON string for related data (e.g., { gameId: 123 })
  payload: text("payload"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * The `defect_reports` table stores user-submitted bug reports.
 */
export const defectReports = pgTable("defect_reports", {
  id: serial("id").primaryKey(),
  userId: text("user_id").references(() => users.userId), // Nullable for anonymous reports
  description: text("description").notNull(),
  stepsToReproduce: text("steps_to_reproduce"),
  gameId: integer("game_id").references(() => games.gameId), // Optional context
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  status: varchar("status", { length: 50 }).default("open").notNull(),
});

/**
 * The `feedback` table stores user survey responses.
 */
export const feedback = pgTable("feedback", {
  id: serial("id").primaryKey(),
  userId: text("user_id").references(() => users.userId), // Nullable for anonymous feedback
  rating: integer("rating").notNull(), // 1-5 star rating
  comment: text("comment"),
  surveyId: varchar("survey_id", { length: 50 }).notNull(), // e.g., "post_first_game"
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
/**
 * Friendships are one-directional bookmarks (add by callsign, no
 * acceptance step) used for one-tap invites.
 */
export const friendships = pgTable(
  "friendships",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").references(() => users.userId, { onDelete: "cascade" }).notNull(),
    friendId: text("friend_id").references(() => users.userId, { onDelete: "cascade" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uniqueFriendship: unique("unique_friendship").on(table.userId, table.friendId),
  })
);

/**
 * User blocks (migration 0013): one-directional storage, symmetric
 * effect (see netlify/functions/utils/blocks.ts). Accessed via raw
 * SQL so the app works before the migration runs.
 */
export const userBlocks = pgTable(
  "user_blocks",
  {
    blockerId: text("blocker_id").notNull(),
    blockedId: text("blocked_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.blockerId, table.blockedId] }),
  })
);

/** Presence lease: user is visibly viewing this game (migration 0008). */
export const gamePresence = pgTable(
  "game_presence",
  {
    userId: text("user_id").notNull(),
    gameId: integer("game_id").notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({ pk: primaryKey({ columns: [table.userId, table.gameId] }) })
);

/**
 * Single-use friend invite codes (migration 0009). Only SHA-256 hashes
 * are stored; plaintext is shown to the owner once at issue time.
 * Accessed via raw SQL in netlify/functions/utils/entitlement.ts so the
 * app works before the migration runs.
 */
export const accountInviteCodes = pgTable("account_invite_codes", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  codeHash: text("code_hash").notNull().unique(),
  codeLast4: varchar("code_last4", { length: 4 }).notNull(),
  redeemedBy: text("redeemed_by"),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Stripe webhook idempotency ledger (migration 0009). */
export const stripeUnlockEvents = pgTable("stripe_unlock_events", {
  eventId: text("event_id").primaryKey(),
  type: text("type").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Challenge links (migration 0010): a finished match turned into a
 * shareable challenge. `id` is the unguessable hash in
 * /challenge/<id>, generated like game publicIds. Arcade challenges
 * clone `snapshot` (final board + standings + target score) for any
 * signed-in recipient; multiplayer challenges point at a waiting
 * game (`target_game_id`) with the challenger seated and labeled
 * bots filling every seat except the recipient's. Accessed via raw
 * SQL in netlify/functions/utils/challengeDb.ts so the app works
 * before the migration runs.
 */
export const challenges = pgTable("challenges", {
  id: varchar("id", { length: 16 }).primaryKey(),
  kind: varchar("kind", { length: 20 }).notNull(), // 'arcade' | 'multiplayer'
  source: varchar("source", { length: 20 }).notNull().default("direct"),
  challengerId: text("challenger_id").notNull(),
  challengerName: varchar("challenger_name", { length: 255 }).notNull(),
  challengerIsBot: boolean("challenger_is_bot").default(false).notNull(),
  // Finished game the challenge came from (null for local arcade).
  sourceGameId: integer("source_game_id"),
  // Multiplayer only: the waiting match the recipient joins.
  targetGameId: integer("target_game_id"),
  // JSON string: ChallengeSnapshot (src/game/challenge.ts).
  snapshot: text("snapshot").notNull(),
  status: varchar("status", { length: 20 }).notNull().default("open"),
  // Same environment stamp as games (migration 0011): a challenge
  // created in dev/preview is only viewable/acceptable there, arcade
  // challenges included. Legacy rows default to 'production'.
  environment: varchar("environment", { length: 128 }).notNull().default("production"),
  acceptedBy: text("accepted_by"),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
