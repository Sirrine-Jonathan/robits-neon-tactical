import 'dotenv/config';
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import { like, or, eq, inArray } from "drizzle-orm";
import * as schema from "../db/schema"; 

const run = async () => {
    try {
        console.log("Starting cleanup of test users...");
        if (!process.env.NETLIFY_DATABASE_URL) {
            throw new Error("NETLIFY_DATABASE_URL is missing");
        }
        
        const sql = neon(process.env.NETLIFY_DATABASE_URL);
        const db = drizzle(sql, { schema });

        // 1. Identify users to delete
        // Patterns: 'auth_user_%', 'host_%', 'guest_%', 'rob_%'
        const usersToDelete = await db.select({
            userId: schema.users.userId,
            username: schema.users.username
        }).from(schema.users).where(
            or(
                like(schema.users.username, 'auth_user_%'),
                like(schema.users.username, 'host_%'),
                like(schema.users.username, 'guest_%'),
                like(schema.users.username, 'test_%'),
                like(schema.users.username, 'bug_%'),
                like(schema.users.username, 'rob_%'),
                like(schema.users.username, 'guestmax_%'),
                like(schema.users.username, 'hostmax_%'),
                like(schema.users.username, 'metauser%'),
                like(schema.users.username, 'hwin%'),
                like(schema.users.username, 'gwin%')
            )
        );

        if (usersToDelete.length === 0) {
            console.log("No test users found to delete.");
            return;
        }

        console.log(`Found ${usersToDelete.length} test users to delete.`);
        const userIds = usersToDelete.map(u => u.userId);

        // Process in chunks if necessary, but for "excess users" (likely < 1000) one go is probably fine.
        // However, Neon serverless might timeout on massive deletes. Let's try batching if the list is huge, 
        // but simple logic first.
        
        console.log("Deleting associated data...");

        // 2. Delete Notifications
        const deletedNotifs = await db.delete(schema.notifications).where(inArray(schema.notifications.userId, userIds));
        console.log("Notifications deleted.");

        // 3. Delete Games owned by these users
        // This should cascade to game_players, game_moves, turn_results via DB constraints if they exist, 
        // or we manual delete. The existing function did manual delete, so I will too to be safe.
        // BUT, we can't easily identifying "games owned by these users" then "players in those games" efficiently without complex joins.
        // Let's rely on standard logic: Delete games owned by them.
        
        // Find games owned by these users
        const gamesToDelete = await db.select({ gameId: schema.games.gameId }).from(schema.games).where(inArray(schema.games.ownerId, userIds));
        const gameIdsToDelete = gamesToDelete.map(g => g.gameId);
        
        if (gameIdsToDelete.length > 0) {
            console.log(`Found ${gameIdsToDelete.length} games to delete.`);
            
            // Delete dependent game data explicitly if cascades aren't trusted
            await db.delete(schema.turnResults).where(inArray(schema.turnResults.gameId, gameIdsToDelete));
            await db.delete(schema.gameMoves).where(inArray(schema.gameMoves.gameId, gameIdsToDelete));
            await db.delete(schema.gamePlayers).where(inArray(schema.gamePlayers.gameId, gameIdsToDelete));
            
            // Delete the games
            await db.delete(schema.games).where(inArray(schema.games.gameId, gameIdsToDelete));
            console.log("Owned games deleted.");
        }

        // 4. Delete game_players records for these users (games they joined but didn't own)
        await db.delete(schema.gamePlayers).where(inArray(schema.gamePlayers.userId, userIds));
        console.log("Game participations deleted.");
        
        // 5. Delete Defect Reports & Feedback (Linked to users)
        await db.delete(schema.defectReports).where(inArray(schema.defectReports.userId, userIds));
        await db.delete(schema.feedback).where(inArray(schema.feedback.userId, userIds));

        // 5.5 Delete Anonymous Test Reports & Feedback
        console.log("Cleaning anonymous test reports...");
        await db.delete(schema.defectReports).where(
            or(
                like(schema.defectReports.description, '%E2E%'),
                like(schema.defectReports.description, '%Test%')
            )
        );
        await db.delete(schema.feedback).where(
            or(
                like(schema.feedback.comment, '%E2E%'),
                like(schema.feedback.comment, '%Test%')
            )
        );

        // 6. Delete the users
        await db.delete(schema.users).where(inArray(schema.users.userId, userIds));
        console.log(`Successfully deleted ${usersToDelete.length} test users and their artifacts.`);

    } catch (e) {
        console.error("Cleanup FAILED:", e);
    }
};

run();
