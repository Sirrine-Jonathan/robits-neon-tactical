import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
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
        const arcadeGameId = userId * -1;
        let game = (await db.select().from(schema.games).where(eq(schema.games.gameId, arcadeGameId)).limit(1))[0];
        if (!game) {
            console.log(`[ARCADE] Initializing first-time session for User ${userId} with ID ${arcadeGameId}`);
            const isTest = event.queryStringParameters?.test === "true";
            let boardSettings;
            if (isTest) {
                const hazards = [];
                // Conveyor Chain
                hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 1 }, dir: Direction.SOUTH });
                hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 2 }, dir: Direction.SOUTH });
                hazards.push({ type: "CONVEYOR", pos: { x: 0, y: 3 }, dir: Direction.EAST });
                hazards.push({ type: "CONVEYOR", pos: { x: 1, y: 3 }, dir: Direction.SOUTH });
                // Immediate
                hazards.push({ type: "SLICK", pos: { x: 2, y: 1 } });
                hazards.push({ type: "WARP", pos: { x: 3, y: 1 }, targetPos: { x: 3, y: 7 } });
                hazards.push({ type: "WARP", pos: { x: 3, y: 7 }, targetPos: { x: 3, y: 1 } });
                hazards.push({ type: "SHOCK", pos: { x: 4, y: 1 } });
                // Turn-Based
                hazards.push({ type: "MAGNET", pos: { x: 5, y: 1 } });
                hazards.push({ type: "ROTATOR", pos: { x: 6, y: 1 }, clockwise: true });
                hazards.push({ type: "ROTATOR", pos: { x: 7, y: 1 }, clockwise: false });
                hazards.push({ type: "SCRAMBLER", pos: { x: 8, y: 1 } });
                // Pushers
                hazards.push({ type: "PUSHER", pos: { x: 9, y: 1 }, dir: Direction.NORTH });
                hazards.push({ type: "PUSHER", pos: { x: 10, y: 1 }, dir: Direction.EAST });
                hazards.push({ type: "PUSHER", pos: { x: 11, y: 1 }, dir: Direction.SOUTH });
                // Spawners
                hazards.push({ type: "COIN_SPAWNER", pos: { x: 5, y: 5 }, interval: 2 });
                hazards.push({ type: "COIN_SPAWNER", pos: { x: 6, y: 5 }, interval: 2 });
                boardSettings = { gridSize: GRID_SIZE, walls: [], coins: [{ x: 5, y: 0 }, { x: 6, y: 0 }], hazards, isTest: true };
            }
            else {
                const { walls, coins, hazards } = generateBoardElements();
                boardSettings = { gridSize: GRID_SIZE, walls, coins, hazards, isTest: false };
            }
            // Create the unique arcade row
            await db.insert(schema.games).values({
                gameId: arcadeGameId,
                status: 'active',
                isSingleplayer: true,
                ownerId: userId,
                currentTurn: 1,
                settings: JSON.stringify(boardSettings)
            });
            // Add Player 1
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
            await db.insert(schema.gamePlayers).values({
                gameId: arcadeGameId,
                userId,
                team: "PLAYER_1",
                robotState: JSON.stringify(initialRobotState)
            });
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
                    gameId: arcadeGameId,
                    userId: null,
                    team: `BOT_${i + 1}`,
                    robotState: JSON.stringify(botState)
                });
            }
            game = (await db.select().from(schema.games).where(eq(schema.games.gameId, arcadeGameId)).limit(1))[0];
        }
        return {
            statusCode: 200,
            body: JSON.stringify({ gameId: arcadeGameId }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Get arcade game error:", error);
        return { statusCode: 500, body: error.message };
    }
};
