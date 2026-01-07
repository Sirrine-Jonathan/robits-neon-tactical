import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js";
import { eq } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { Team, Direction } from "../../types.js"; // Import RobotState etc. from root types.ts
import { GRID_SIZE } from "../../constants.js"; // Import GRID_SIZE
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql, { schema });
const JWT_SECRET = process.env.JWT_SECRET;
// Max players allowed in a game (increased to 4)
const MAX_PLAYERS = 4;
export const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    // 1. Authentication
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Missing token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const token = authHeader.split(" ")[1];
    let userId;
    let username;
    try {
        if (!JWT_SECRET)
            throw new Error("JWT Secret missing");
        const decoded = jwt.verify(token, JWT_SECRET);
        userId = decoded.userId;
        username = decoded.username;
    }
    catch (error) {
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const { gameId } = JSON.parse(event.body || "{}");
        if (!gameId) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Game ID is required." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 2. Check game status and player count
        const game = (await db
            .select()
            .from(schema.games)
            .where(eq(schema.games.gameId, gameId))
            .limit(1))[0];
        if (!game) {
            return {
                statusCode: 404,
                body: JSON.stringify({ message: "Game not found." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        if (game.status !== "waiting") {
            return {
                statusCode: 400,
                body: JSON.stringify({
                    message: `Game is not in 'waiting' status. Current status: ${game.status}`,
                }),
                headers: { "Content-Type": "application/json" },
            };
        }
        const playersInGame = await db
            .select()
            .from(schema.gamePlayers)
            .where(eq(schema.gamePlayers.gameId, gameId));
        if (playersInGame.length >= MAX_PLAYERS) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Game is full." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        if (playersInGame.some((p) => p.userId === userId)) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "You have already joined this game." }),
                headers: { "Content-Type": "application/json" },
            };
        }
        // 3. Add user as a player
        // Define starting positions for up to 4 players
        const startPositions = [
            { x: 0, y: 0 },
            { x: GRID_SIZE - 1, y: GRID_SIZE - 1 },
            { x: GRID_SIZE - 1, y: 0 },
            { x: 0, y: GRID_SIZE - 1 }
        ];
        const playerColors = ["cyan", "fuchsia", "orange", "purple"];
        const playerFacings = [Direction.SOUTH, Direction.NORTH, Direction.SOUTH, Direction.NORTH];
        const playerIndex = playersInGame.length;
        const initialRobotState = {
            id: "TEMP_ID", // Will be replaced by serial ID on fetch
            team: Team.PLAYER,
            name: username, // Use username from token
            position: startPositions[playerIndex],
            facing: playerFacings[playerIndex],
            maxHp: 100,
            currentHp: 100,
            coins: 0,
            color: playerColors[playerIndex],
            skipCommandFlag: false,
        };
        await db.insert(schema.gamePlayers).values({
            gameId,
            userId,
            team: `PLAYER_${playerIndex + 1}`,
            robotState: JSON.stringify(initialRobotState),
        });
        console.log(`[JOIN GAME] User ${userId} (${username}) joined Match ${gameId}. Slot: ${playerIndex + 1}`);
        // 4. Note: Game status is no longer automatically set to 'active'.
        // The host must start the game manually.
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: `Successfully joined game ${gameId}.`,
                gameId,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Join game error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error joining game.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
