import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js";
import jwt from "jsonwebtoken";
import { generateBoardElements } from "../../src/game/boardGenerator.js";
import { GRID_SIZE } from "../../constants.js";
import { Team, Direction } from "../../types.js";
import { generateGameName } from "./utils/nameGenerator.js";
export const handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: "Method Not Allowed" }),
            headers: { "Content-Type": "application/json" },
        };
    }
    const dbUrl = process.env.NETLIFY_DATABASE_URL;
    const JWT_SECRET = process.env.JWT_SECRET;
    if (!dbUrl) {
        console.error("NETLIFY_DATABASE_URL is not set.");
        return {
            statusCode: 500,
            body: JSON.stringify({ message: "Server configuration error: Database URL missing." }),
        };
    }
    // 1. Authentication
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        console.warn("Authentication failed: Missing or malformed Authorization header.");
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
        if (!JWT_SECRET) {
            console.error("JWT_SECRET is not defined in the environment.");
            throw new Error("JWT Secret missing");
        }
        const decoded = jwt.verify(token, JWT_SECRET);
        userId = decoded.userId;
        username = decoded.username;
    }
    catch (error) {
        console.warn("Authentication failed: Invalid token.", { error: error.message });
        return {
            statusCode: 401,
            body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
            headers: { "Content-Type": "application/json" },
        };
    }
    try {
        const sql = neon(dbUrl);
        const db = drizzle(sql);
        const isTest = event.queryStringParameters?.test === "true";
        // 2. Generate Board
        const { walls, coins, hazards } = generateBoardElements(isTest);
        const boardSettings = {
            gridSize: GRID_SIZE,
            walls,
            coins,
            hazards,
            isTest
        };
        // 3. Create Game Record
        let gameId;
        let attempts = 0;
        while (true) {
            try {
                const name = generateGameName() + (attempts > 5 ? ` ${attempts}` : ""); // Start appending numbers if struggling
                const newGame = await db.insert(schema.games).values({
                    status: 'waiting',
                    currentTurn: 1,
                    settings: JSON.stringify(boardSettings),
                    name: name
                }).returning({ gameId: schema.games.gameId, name: schema.games.name });
                gameId = newGame[0].gameId;
                console.log(`[CREATE GAME] New match initialized: ID ${gameId} "${newGame[0].name}" by User ${userId} (${username})`);
                break;
            }
            catch (e) {
                // Check for unique violation on name
                if (e.message?.includes("unique constraint") || e.code === "23505") {
                    attempts++;
                    if (attempts > 20)
                        throw new Error("Failed to generate unique game name");
                    continue;
                }
                throw e;
            }
        }
        // 4. Add Creator as Player 1
        const initialRobotState = {
            id: "TEMP_ID", // Will be replaced by serial ID on fetch
            team: Team.PLAYER,
            name: username, // Use username from token
            position: { x: 0, y: 0 }, // Player 1 start
            facing: Direction.SOUTH,
            maxHp: 100,
            currentHp: 100,
            coins: 0,
            color: "cyan",
            skipCommandFlag: false
        };
        await db.insert(schema.gamePlayers).values({
            gameId,
            userId,
            team: "PLAYER_1", // Use descriptive team IDs for multiplayer
            robotState: JSON.stringify(initialRobotState)
        });
        return {
            statusCode: 201,
            body: JSON.stringify({
                message: "Game created successfully.",
                gameId: gameId,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
    catch (error) {
        console.error("Create game error:", error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: "Internal Server Error creating game.",
                error: error.message,
            }),
            headers: { "Content-Type": "application/json" },
        };
    }
};
