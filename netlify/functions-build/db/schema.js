"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stripeUnlockEvents = exports.accountInviteCodes = exports.gamePresence = exports.friendships = exports.feedback = exports.defectReports = exports.notifications = exports.turnResults = exports.gameMoves = exports.gamePlayers = exports.games = exports.users = void 0;
const pg_core_1 = require("drizzle-orm/pg-core");
/**
 * The `users` table stores user profile information linked to Neon Auth.
 * Authentication (password, verification) is handled by Neon.
 */
exports.users = (0, pg_core_1.pgTable)("users", {
    // Neon Auth User ID (UUID string)
    userId: (0, pg_core_1.text)("user_id").primaryKey(),
    username: (0, pg_core_1.varchar)("username", { length: 255 }).notNull(),
    // Last username change; null = never changed (first change is free).
    // Cooldown enforced server-side in change-username.ts (10 days).
    usernameChangedAt: (0, pg_core_1.timestamp)("username_changed_at", { withTimezone: true }),
    email: (0, pg_core_1.varchar)("email", { length: 255 }).notNull(),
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
    // Subscription/Premium status
    isPremiumUser: (0, pg_core_1.boolean)("is_premium_user").default(false).notNull(),
    premiumExpiresAt: (0, pg_core_1.timestamp)("premium_expires_at", { withTimezone: true }),
    // Timestamps
    createdAt: (0, pg_core_1.timestamp)("created_at", { withTimezone: true })
        .defaultNow()
        .notNull(),
    updatedAt: (0, pg_core_1.timestamp)("updated_at", { withTimezone: true })
        .defaultNow()
        .notNull(),
}, (table) => ({
    uniqueEmail: (0, pg_core_1.unique)("unique_email").on(table.email),
    uniqueUsername: (0, pg_core_1.unique)("unique_username").on(table.username),
}));
/**
 * The `games` table tracks the global state of a multiplayer match.
 */
exports.games = (0, pg_core_1.pgTable)("games", {
    gameId: (0, pg_core_1.serial)("game_id").primaryKey(),
    // Unguessable public identifier used in shareable URLs
    // (/game/<publicId>). Numeric PK stays internal; legacy
    // /game/<number> links still resolve. Null on pre-existing rows
    // until lazily backfilled on first read.
    publicId: (0, pg_core_1.varchar)("public_id", { length: 16 }).unique(),
    // Thematic identifier name (e.g., "Heavenly Freakazoids")
    name: (0, pg_core_1.varchar)("name", { length: 255 }).unique(),
    // Status: 'waiting' (for players), 'active' (in progress), 'completed', 'cancelled'
    status: (0, pg_core_1.varchar)("status", { length: 50 }).notNull().default("waiting"),
    isSingleplayer: (0, pg_core_1.boolean)("is_singleplayer").default(false).notNull(),
    ownerId: (0, pg_core_1.text)("owner_id").references(() => exports.users.userId), // For singleplayer games
    currentTurn: (0, pg_core_1.integer)("current_turn").notNull().default(1),
    // JSON string storing board configuration (walls, coins, hazards) and game rules
    settings: (0, pg_core_1.text)("settings").default("{}").notNull(),
    // JSON string: Array of state snapshots for the last turn's execution
    executionLog: (0, pg_core_1.text)("execution_log"),
    lastTurnAt: (0, pg_core_1.timestamp)("last_turn_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: (0, pg_core_1.timestamp)("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: (0, pg_core_1.timestamp)("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
/**
 * The `game_players` table links users to games and stores their specific robot state.
 */
exports.gamePlayers = (0, pg_core_1.pgTable)("game_players", {
    id: (0, pg_core_1.serial)("id").primaryKey(),
    gameId: (0, pg_core_1.integer)("game_id").references(() => exports.games.gameId, { onDelete: "cascade" }).notNull(),
    userId: (0, pg_core_1.text)("user_id").references(() => exports.users.userId), // Null for bots
    // 'PLAYER' or 'ENEMY' (though mostly PLAYER for this table)
    team: (0, pg_core_1.varchar)("team", { length: 20 }).default("PLAYER").notNull(),
    // JSON string: { position: {x,y}, facing: 0-3, hp: 100, coins: 0, color: '...' }
    robotState: (0, pg_core_1.text)("robot_state").notNull(),
    joinedAt: (0, pg_core_1.timestamp)("joined_at", { withTimezone: true }).defaultNow().notNull(),
});
/**
 * The `game_moves` table records the planned commands for a specific turn.
 * Once all players in a game have locked moves for the current turn, execution begins.
 */
exports.gameMoves = (0, pg_core_1.pgTable)("game_moves", {
    id: (0, pg_core_1.serial)("id").primaryKey(),
    gameId: (0, pg_core_1.integer)("game_id").references(() => exports.games.gameId, { onDelete: "cascade" }).notNull(),
    playerId: (0, pg_core_1.integer)("player_id").references(() => exports.gamePlayers.id, { onDelete: "cascade" }).notNull(),
    turnNumber: (0, pg_core_1.integer)("turn_number").notNull(),
    // JSON string: Array of Command objects or CommandTypes
    moves: (0, pg_core_1.text)("moves").notNull(),
    lockedAt: (0, pg_core_1.timestamp)("locked_at", { withTimezone: true }).defaultNow().notNull(),
});
/**
 * The `turn_results` table stores the execution log for every turn of a game.
 */
exports.turnResults = (0, pg_core_1.pgTable)("turn_results", {
    id: (0, pg_core_1.serial)("id").primaryKey(),
    gameId: (0, pg_core_1.integer)("game_id").references(() => exports.games.gameId, { onDelete: "cascade" }).notNull(),
    turnNumber: (0, pg_core_1.integer)("turn_number").notNull(),
    // JSON string: The full execution log (snapshots) for this turn
    executionLog: (0, pg_core_1.text)("execution_log").notNull(),
    // JSON string: The moves submitted by each player for this turn, in execution order
    movesData: (0, pg_core_1.text)("moves_data"),
    createdAt: (0, pg_core_1.timestamp)("created_at", { withTimezone: true }).defaultNow().notNull(),
});
/**
 * The `notifications` table stores alerts and invites for users.
 */
exports.notifications = (0, pg_core_1.pgTable)("notifications", {
    id: (0, pg_core_1.serial)("id").primaryKey(),
    userId: (0, pg_core_1.text)("user_id").references(() => exports.users.userId, { onDelete: "cascade" }).notNull(),
    // Type of notification: 'invite', 'game_start', 'turn_execution', 'move_reminder'
    type: (0, pg_core_1.varchar)("type", { length: 50 }).notNull(),
    title: (0, pg_core_1.text)("title").notNull(),
    message: (0, pg_core_1.text)("message"),
    // JSON string for related data (e.g., { gameId: 123 })
    payload: (0, pg_core_1.text)("payload"),
    createdAt: (0, pg_core_1.timestamp)("created_at", { withTimezone: true }).defaultNow().notNull(),
});
/**
 * The `defect_reports` table stores user-submitted bug reports.
 */
exports.defectReports = (0, pg_core_1.pgTable)("defect_reports", {
    id: (0, pg_core_1.serial)("id").primaryKey(),
    userId: (0, pg_core_1.text)("user_id").references(() => exports.users.userId), // Nullable for anonymous reports
    description: (0, pg_core_1.text)("description").notNull(),
    stepsToReproduce: (0, pg_core_1.text)("steps_to_reproduce"),
    gameId: (0, pg_core_1.integer)("game_id").references(() => exports.games.gameId), // Optional context
    createdAt: (0, pg_core_1.timestamp)("created_at", { withTimezone: true }).defaultNow().notNull(),
    status: (0, pg_core_1.varchar)("status", { length: 50 }).default("open").notNull(),
});
/**
 * The `feedback` table stores user survey responses.
 */
exports.feedback = (0, pg_core_1.pgTable)("feedback", {
    id: (0, pg_core_1.serial)("id").primaryKey(),
    userId: (0, pg_core_1.text)("user_id").references(() => exports.users.userId), // Nullable for anonymous feedback
    rating: (0, pg_core_1.integer)("rating").notNull(), // 1-5 star rating
    comment: (0, pg_core_1.text)("comment"),
    surveyId: (0, pg_core_1.varchar)("survey_id", { length: 50 }).notNull(), // e.g., "post_first_game"
    createdAt: (0, pg_core_1.timestamp)("created_at", { withTimezone: true }).defaultNow().notNull(),
});
/**
 * Friendships are one-directional bookmarks (add by callsign, no
 * acceptance step) used for one-tap invites.
 */
exports.friendships = (0, pg_core_1.pgTable)("friendships", {
    id: (0, pg_core_1.serial)("id").primaryKey(),
    userId: (0, pg_core_1.text)("user_id").references(() => exports.users.userId, { onDelete: "cascade" }).notNull(),
    friendId: (0, pg_core_1.text)("friend_id").references(() => exports.users.userId, { onDelete: "cascade" }).notNull(),
    createdAt: (0, pg_core_1.timestamp)("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    uniqueFriendship: (0, pg_core_1.unique)("unique_friendship").on(table.userId, table.friendId),
}));
/** Presence lease: user is visibly viewing this game (migration 0008). */
exports.gamePresence = (0, pg_core_1.pgTable)("game_presence", {
    userId: (0, pg_core_1.text)("user_id").notNull(),
    gameId: (0, pg_core_1.integer)("game_id").notNull(),
    lastSeenAt: (0, pg_core_1.timestamp)("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({ pk: (0, pg_core_1.primaryKey)({ columns: [table.userId, table.gameId] }) }));
/**
 * Single-use friend invite codes (migration 0009). Only SHA-256 hashes
 * are stored; plaintext is shown to the owner once at issue time.
 * Accessed via raw SQL in netlify/functions/utils/entitlement.ts so the
 * app works before the migration runs.
 */
exports.accountInviteCodes = (0, pg_core_1.pgTable)("account_invite_codes", {
    id: (0, pg_core_1.text)("id").primaryKey(),
    ownerId: (0, pg_core_1.text)("owner_id").notNull(),
    codeHash: (0, pg_core_1.text)("code_hash").notNull().unique(),
    codeLast4: (0, pg_core_1.varchar)("code_last4", { length: 4 }).notNull(),
    redeemedBy: (0, pg_core_1.text)("redeemed_by"),
    redeemedAt: (0, pg_core_1.timestamp)("redeemed_at", { withTimezone: true }),
    createdAt: (0, pg_core_1.timestamp)("created_at", { withTimezone: true }).defaultNow().notNull(),
});
/** Stripe webhook idempotency ledger (migration 0009). */
exports.stripeUnlockEvents = (0, pg_core_1.pgTable)("stripe_unlock_events", {
    eventId: (0, pg_core_1.text)("event_id").primaryKey(),
    type: (0, pg_core_1.text)("type").notNull(),
    processedAt: (0, pg_core_1.timestamp)("processed_at", { withTimezone: true }).defaultNow().notNull(),
});
