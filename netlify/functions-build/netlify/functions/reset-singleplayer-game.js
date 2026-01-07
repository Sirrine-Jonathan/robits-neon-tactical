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
    if (event.httpMethod !== "POST") {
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
        const isTest = event.queryStringParameters?.test === "true";
        console.log(`[ARCADE] Resetting session for User ${userId}. Test: ${isTest}`);
        // 1. Wipe everything related to this specific arcade ID
        await db.delete(schema.turnResults).where(eq(schema.turnResults.gameId, arcadeGameId));
        await db.delete(schema.gameMoves).where(eq(schema.gameMoves.gameId, arcadeGameId));
        await db.delete(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, arcadeGameId));
        await db.delete(schema.games).where(eq(schema.games.gameId, arcadeGameId));
        // 2. Re-initialize immediately using centralized board generator
        const { walls, coins, hazards } = generateBoardElements(isTest);
        const boardSettings = {
            gridSize: GRID_SIZE,
            walls,
            coins,
            hazards,
            isTest
        };
        await db.insert(schema.games).values({
            gameId: arcadeGameId,
            status: 'active',
            isSingleplayer: true,
            ownerId: userId,
            currentTurn: 1,
            settings: JSON.stringify(boardSettings)
        });
        const initialRobotState = {
            id: `player-${userId}`, team: Team.PLAYER, name: username,
            position: { x: 0, y: 0 }, facing: Direction.SOUTH,
            maxHp: 100, currentHp: 100, coins: 0, color: "cyan", skipCommandFlag: false
        };
        await db.insert(schema.gamePlayers).values({
            gameId: arcadeGameId, userId, team: "PLAYER_1",
            robotState: JSON.stringify(initialRobotState)
        });
        const botConfigs = [
            { name: "SIGMA", pos: { x: GRID_SIZE - 1, y: 0 }, color: "fuchsia", facing: Direction.SOUTH },
            { name: "OMEGA", pos: { x: 0, y: GRID_SIZE - 1 }, color: "orange", facing: Direction.NORTH },
            { name: "DELTA", pos: { x: GRID_SIZE - 1, y: GRID_SIZE - 1 }, color: "purple", facing: Direction.NORTH }
        ];
        for (let i = 0; i < botConfigs.length; i++) {
            const config = botConfigs[i];
            const botState = {
                id: `bot-${i}`, team: Team.ENEMY, name: config.name,
                position: config.pos, facing: config.facing,
                maxHp: 100, currentHp: 100, coins: 0, color: config.color, skipCommandFlag: false
            };
            await db.insert(schema.gamePlayers).values({
                gameId: arcadeGameId, userId: null, team: `BOT_${i + 1}`,
                robotState: JSON.stringify(botState)
            });
        }
        return {
            statusCode: 200,
            body: JSON.stringify({ message: "Arcade session reset successfully.", gameId: arcadeGameId }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Reset arcade error:", error);
        return { statusCode: 500, body: error.message };
    }
};
