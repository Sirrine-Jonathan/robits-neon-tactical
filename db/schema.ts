import {
  pgTable,
  serial,
  varchar,
  text,
  boolean,
  timestamp,
  unique,
  integer,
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
    email: varchar("email", { length: 255 }).notNull(),

    // Subscription/Premium status
    isPremiumUser: boolean("is_premium_user").default(false).notNull(),
    premiumExpiresAt: timestamp("premium_expires_at", { withTimezone: true }),

    // Robot appearance preferences, applied to new games.
    robotColor: varchar("robot_color", { length: 50 }).default("cyan").notNull(),
    robotShape: varchar("robot_shape", { length: 50 }).default("default").notNull(),
    robotSymbol: varchar("robot_symbol", { length: 50 }).default("default").notNull(),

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
  // Thematic identifier name (e.g., "Heavenly Freakazoids")
  name: varchar("name", { length: 255 }).unique(),
  // Status: 'waiting' (for players), 'active' (in progress), 'completed', 'cancelled'
  status: varchar("status", { length: 50 }).notNull().default("waiting"),
  isSingleplayer: boolean("is_singleplayer").default(false).notNull(),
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
 * The `presence` table tracks active viewers of specific games.
 * Used to suppress 'turn finished' notifications for users already watching.
 */
export const presence = pgTable("presence", {
  id: serial("id").primaryKey(),
  userId: text("user_id").references(() => users.userId, { onDelete: "cascade" }).notNull(),
  gameId: integer("game_id").references(() => games.gameId, { onDelete: "cascade" }).notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  uniqueUserGame: unique("unique_user_game").on(table.userId, table.gameId),
}));