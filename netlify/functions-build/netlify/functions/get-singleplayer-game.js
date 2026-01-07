import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js";
import { eq } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { generateBoardElements } from "../../src/game/boardGenerator.js";
import { GRID_SIZE } from "../../constants.js";
import { Team, Direction } from "../../types.js";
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
            const { walls, coins, hazards } = generateBoardElements(isTest);
            const boardSettings = { gridSize: GRID_SIZE, walls, coins, hazards, isTest };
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
                id: `player-${userId}`,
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
            const botConfigs = [
                { name: "SIGMA", pos: { x: GRID_SIZE - 1, y: 0 }, color: "fuchsia", facing: Direction.SOUTH },
                { name: "OMEGA", pos: { x: 0, y: GRID_SIZE - 1 }, color: "orange", facing: Direction.NORTH },
                { name: "DELTA", pos: { x: GRID_SIZE - 1, y: GRID_SIZE - 1 }, color: "purple", facing: Direction.NORTH }
            ];
            for (let i = 0; i < botConfigs.length; i++) {
                const config = botConfigs[i];
                const botState = {
                    id: `bot-${i}`,
                    team: Team.ENEMY,
                    name: config.name,
                    position: config.pos,
                    facing: config.facing,
                    maxHp: 100,
                    currentHp: 100,
                    coins: 0,
                    color: config.color,
                    skipCommandFlag: false
                };
                await db.insert(schema.gamePlayers).values({
                    gameId: arcadeGameId, userId: null, team: `BOT_${i + 1}`,
                    robotState: JSON.stringify(botState)
                });
            }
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
