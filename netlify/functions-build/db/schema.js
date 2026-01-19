"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.feedback = exports.defectReports = exports.notifications = exports.turnResults = exports.gameMoves = exports.gamePlayers = exports.games = exports.users = void 0;
const pg_core_1 = require("drizzle-orm/pg-core");
/**
 * The `users` table stores user profile information linked to Neon Auth.
 * Authentication (password, verification) is handled by Neon.
 */
exports.users = (0, pg_core_1.pgTable)("users", {
    // Neon Auth User ID (UUID string)
    userId: (0, pg_core_1.text)("user_id").primaryKey(),
    username: (0, pg_core_1.varchar)("username", { length: 255 }).notNull(),
    email: (0, pg_core_1.varchar)("email", { length: 255 }).notNull(),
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
    // Robot Customization
    robotColor: (0, pg_core_1.varchar)("robot_color", { length: 50 }).default("cyan").notNull(),
    robotShape: (0, pg_core_1.varchar)("robot_shape", { length: 50 }).default("default").notNull(),
    robotSymbol: (0, pg_core_1.varchar)("robot_symbol", { length: 50 }).default("default").notNull(),
}, (table) => ({
    uniqueEmail: (0, pg_core_1.unique)("unique_email").on(table.email),
    uniqueUsername: (0, pg_core_1.unique)("unique_username").on(table.username),
}));
/**
 * The `games` table tracks the global state of a multiplayer match.
 */
exports.games = (0, pg_core_1.pgTable)("games", {
    gameId: (0, pg_core_1.serial)("game_id").primaryKey(),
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
    isRead: (0, pg_core_1.boolean)("is_read").default(false).notNull(),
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
