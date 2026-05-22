import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      body: JSON.stringify({ message: "Method Not Allowed" }),
    };
  }

  // 1. Verify Token
  const authHeader = event.headers.authorization || event.headers.Authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { statusCode: 401, body: JSON.stringify({ message: "Missing token" }) };
  }
  const token = authHeader.split(" ")[1];

  let userClaims;
  try {
    userClaims = await verifyNeonToken(token);
  } catch (e: any) {
    return { statusCode: 401, body: JSON.stringify({ message: "Invalid token" }) };
  }

  const { sub: userId } = userClaims;
  
  try {
    const db = getDbClient();

    // 2. Fetch user to verify they are a test user
    const userToDelete = await db.select().from(schema.users).where(eq(schema.users.userId, userId)).limit(1);

    if (userToDelete.length === 0) {
      return { statusCode: 404, body: JSON.stringify({ message: "User not found" }) };
    }

    const user = userToDelete[0];
    const isTestUser = user.username.startsWith("auth_user_") || 
                       user.username.startsWith("host") || 
                       user.username.startsWith("guest") ||
                       user.username.startsWith("bug_reporter_") ||
                       user.username.startsWith("rob_");

    if (!isTestUser) {
        return { 
            statusCode: 403, 
            body: JSON.stringify({ message: "Operation not allowed. Not a test user." }) 
        };
    }

    console.log(`Deleting test user: ${user.username} (${userId})`);

    // 3. Cleanup dependencies
    // Delete notifications (handled by cascade in schema, but being safe)
    await db.delete(schema.notifications).where(eq(schema.notifications.userId, userId));
    
    // Delete games owned by user (will cascade delete game_players, game_moves, etc. if set up, checking schema...)
    // Schema: 
    // games: ownerId -> users.userId (NO CASCADE defined in schema.ts read earlier)
    // game_players: gameId -> games.gameId (CASCADE defined)
    // game_moves: playerId -> gamePlayers.id (CASCADE defined)
    // turn_results: gameId -> games.gameId (CASCADE defined)
    
    // So if we delete games, the rest should go.
    // But we also need to handle game_players entries for games this user joined but DOES NOT own.
    
    // Step 3a: Delete games owned by this user
    await db.delete(schema.games).where(eq(schema.games.ownerId, userId));

    // Step 3b: Delete game_players records for this user (for games they joined but don't own)
    // Note: Deleting a player might leave a game in a weird state, but for test cleanup it's fine.
    await db.delete(schema.gamePlayers).where(eq(schema.gamePlayers.userId, userId));

    // 4. Delete user
    await db.delete(schema.users).where(eq(schema.users.userId, userId));

    return {
      statusCode: 200,
      body: JSON.stringify({ message: "Test user deleted successfully" }),
    };

  } catch (error: any) {
    console.error("Delete user error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Server error", error: error.message }),
    };
  }
};
