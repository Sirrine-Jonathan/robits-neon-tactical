import {
  pgTable,
  serial,
  varchar,
  text,
  boolean,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

/**
 * The `users` table stores all user account information, including credentials,
 * verification status, and subscription details.
 */
export const users = pgTable(
  "users",
  {
    // Core user identifiers. `userId` is the property name in TypeScript.
    userId: serial("user_id").primaryKey(),
    username: varchar("username", { length: 255 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),

    // Authentication
    passwordHash: text("password_hash").notNull(),

    // Email verification fields
    emailVerified: boolean("email_verified").default(false).notNull(),
    verificationToken: text("verification_token"),
    verificationTokenExpiresAt: timestamp("verification_token_expires_at", {
      withTimezone: true,
    }),

    // Password reset fields
    resetToken: text("reset_token"),
    resetTokenExpiresAt: timestamp("reset_token_expires_at", {
      withTimezone: true,
    }),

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
