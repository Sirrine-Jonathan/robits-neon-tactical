import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { generateBoardElements } from "../../src/game/boardGenerator";
import { GRID_SIZE } from "../../constants";
import { Team, Direction } from "../../types";
if (!process.env.NETLIFY_DATABASE_URL) {
    throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql, { schema });
const JWT_SECRET = process.env.JWT_SECRET;
export const handler = async (event) => {
    if (event.httpMethod !== "GET") {
        return { statusCode: 405, body: "Method Not Allowed" };
    }
    // 1. Authentication
    const authHeader = event.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return { statusCode: 401, body: "Unauthorized" };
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
        return { statusCode: 401, body: "Invalid token" };
    }
    try {
        // 2. Check for existing singleplayer game
        let game = (await db.select().from(schema.games).where(and(eq(schema.games.ownerId, userId), eq(schema.games.isSingleplayer, true))).limit(1))[0];
        if (game) {
            // Verify it has the correct number of players (1 human + 3 bots)
            const players = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, game.gameId));
            if (players.length < 4) {
                console.log(`[ARCADE ${game.gameId}] Corrupt arcade session detected (missing bots). Deleting.`);
                await db.delete(schema.gameMoves).where(eq(schema.gameMoves.gameId, game.gameId));
                await db.delete(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, game.gameId));
                await db.delete(schema.games).where(eq(schema.games.gameId, game.gameId));
                game = undefined;
            }
        }
        if (!game) {
            // Create new singleplayer game
            const { walls, coins, hazards } = generateBoardElements();
            const boardSettings = { gridSize: GRID_SIZE, walls, coins, hazards };
            const newGame = await db.insert(schema.games).values({
                status: 'active',
                isSingleplayer: true,
                ownerId: userId,
                currentTurn: 1,
                settings: JSON.stringify(boardSettings)
            }).returning({ gameId: schema.games.gameId });
            const gameId = newGame[0].gameId;
            // Add Player
            const initialRobotState = {
                id: "TEMP_ID",
                team: Team.PLAYER,
                name: username,
                position: { x: 0, y: 0 },
                facing: Direction.SOUTH,
                maxHp: 100,
                currentHp: 100,
                coins: 0,
                color: "cyan",
                skipCommandFlag: false
            };
            const p1 = await db.insert(schema.gamePlayers).values({
                gameId,
                userId,
                team: "PLAYER_1",
                robotState: JSON.stringify(initialRobotState)
            }).returning({ id: schema.gamePlayers.id });
            // Add 3 AI Bots
            const bots = [
                { name: "SIGMA", pos: { x: GRID_SIZE - 1, y: 0 }, color: "fuchsia", facing: Direction.SOUTH },
                { name: "OMEGA", pos: { x: 0, y: GRID_SIZE - 1 }, color: "orange", facing: Direction.NORTH },
                { name: "DELTA", pos: { x: GRID_SIZE - 1, y: GRID_SIZE - 1 }, color: "purple", facing: Direction.NORTH }
            ];
            for (let i = 0; i < bots.length; i++) {
                const bot = bots[i];
                const botState = {
                    id: `bot-${i}`,
                    team: Team.ENEMY,
                    name: bot.name,
                    position: bot.pos,
                    facing: bot.facing,
                    maxHp: 100,
                    currentHp: 100,
                    coins: 0,
                    color: bot.color,
                    skipCommandFlag: false
                };
                await db.insert(schema.gamePlayers).values({
                    gameId,
                    userId: null, // AI bot
                    team: `BOT_${i + 1}`,
                    robotState: JSON.stringify(botState)
                });
            }
            // Re-fetch created game
            game = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];
        }
        // Return gameId so client can navigate to SinglePlayerRoom
        return {
            statusCode: 200,
            body: JSON.stringify({ gameId: game.gameId }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Get arcade game error:", error);
        return { statusCode: 500, body: error.message };
    }
};
