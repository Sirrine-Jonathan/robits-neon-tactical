import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { Team } from "../../types"; // Import necessary types
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql, { schema });
const JWT_SECRET = process.env.JWT_SECRET;
export const handler = async (event) => {
    if (event.httpMethod !== "GET") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    // 1. Authentication
    const authHeader = event.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Missing token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const token = authHeader.split(" ")[1];
    let userId;
    try {
        if (!JWT_SECRET)
            throw new Error("JWT Secret missing");
        const decoded = jwt.verify(token, JWT_SECRET);
        userId = decoded.userId;
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    // Extract gameId from path parameters
    const pathParts = event.path.split('/');
    const gameId = parseInt(pathParts[pathParts.length - 1]); // Assuming /get-game-state/{gameId}
    if (isNaN(gameId)) {
        return {
            statusCode: 400,
            body: JSON.stringify({ message: "Invalid Game ID provided." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        // 2. Fetch game details
        const gameResult = await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1);
        const game = gameResult[0];
        if (!game) {
            return {
                statusCode: 404,
                body: JSON.stringify({ message: "Game not found." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 3. Check if user is a participant
        const gamePlayers = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
        const currentUserPlayer = gamePlayers.find(p => p.userId === userId);
        if (!currentUserPlayer) {
            return {
                statusCode: 403,
                body: JSON.stringify({ message: "Forbidden. You are not a player in this game." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 4. Construct BattleState
        const gameSettings = JSON.parse(game.settings); // Assuming settings are JSON string
        // Convert robot states from JSON string to object
        const robots = gamePlayers.map(p => {
            const robotState = JSON.parse(p.robotState);
            return {
                ...robotState,
                id: p.id.toString(), // Use game_players.id as unique robot ID for frontend
                team: p.team === "PLAYER_1" || p.team === "PLAYER_2" ? Team.PLAYER : Team.ENEMY, // Map to frontend Team enum
                userId: p.userId // Store userId for reference
            };
        });
        const playerRobot = robots.find(r => r.userId === userId);
        const enemies = robots.filter(r => r.userId !== userId).map((r, index) => ({
            ...r,
            name: `BOT ${index + 1}` // Generic name for opponent bots, could be actual username
        }));
        if (!playerRobot) {
            return {
                statusCode: 500,
                body: JSON.stringify({ message: "Error: Current user's robot not found in game players." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const battleState = {
            gridSize: gameSettings.gridSize,
            turn: Team.PLAYER, // Always PLAYER in programming phase for the current user
            phase: "PROGRAMMING", // Always start in programming phase when loading
            isThinking: false,
            playerRobot: playerRobot,
            enemies: enemies,
            walls: gameSettings.walls,
            coins: gameSettings.coins,
            hazards: gameSettings.hazards,
            turnCount: game.currentTurn,
        };
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: "Game state fetched successfully.",
                gameState: battleState,
                gameId: game.gameId,
                gameStatus: game.status,
                currentTurn: game.currentTurn,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Get game state error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error fetching game state.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
