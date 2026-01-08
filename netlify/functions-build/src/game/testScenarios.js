"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TEST_SCENARIOS = void 0;
// src/game/testScenarios.ts
const types_1 = require("../../types");
exports.TEST_SCENARIOS = {
    "conveyor-chain": {
        playerRobot: {
            id: "guest-player",
            name: "GUEST_OP",
            position: { x: 0, y: 0 },
            facing: types_1.Direction.SOUTH,
            team: types_1.Team.PLAYER,
            coins: 0,
            currentHp: 100,
            maxHp: 100,
            color: "cyan",
            skipCommandFlag: false,
        },
        hazards: [
            { type: "CONVEYOR", pos: { x: 0, y: 1 }, dir: types_1.Direction.SOUTH },
            { type: "CONVEYOR", pos: { x: 0, y: 2 }, dir: types_1.Direction.SOUTH },
            { type: "CONVEYOR", pos: { x: 0, y: 3 }, dir: types_1.Direction.EAST },
            { type: "CONVEYOR", pos: { x: 1, y: 3 }, dir: types_1.Direction.SOUTH },
        ],
        walls: [],
        coins: [],
    },
    "oil-slick": {
        playerRobot: {
            id: "guest-player",
            name: "GUEST_OP",
            position: { x: 0, y: 0 },
            facing: types_1.Direction.EAST,
            team: types_1.Team.PLAYER,
            coins: 0,
            currentHp: 100,
            maxHp: 100,
            color: "cyan",
            skipCommandFlag: false,
        },
        hazards: [{ type: "SLICK", pos: { x: 1, y: 0 } }],
        walls: [],
        coins: [],
    },
    "warp-jump": {
        playerRobot: {
            id: "guest-player",
            name: "GUEST_OP",
            position: { x: 0, y: 0 },
            facing: types_1.Direction.SOUTH,
            team: types_1.Team.PLAYER,
            coins: 0,
            currentHp: 100,
            maxHp: 100,
            color: "cyan",
            skipCommandFlag: false,
        },
        hazards: [
            { type: "WARP", pos: { x: 0, y: 1 }, targetPos: { x: 10, y: 10 } },
            { type: "WARP", pos: { x: 10, y: 10 }, targetPos: { x: 0, y: 1 } },
        ],
        walls: [],
        coins: [],
    },
    "system-shock": {
        playerRobot: {
            id: "guest-player",
            name: "GUEST_OP",
            position: { x: 0, y: 0 },
            facing: types_1.Direction.SOUTH,
            team: types_1.Team.PLAYER,
            coins: 0,
            currentHp: 100,
            maxHp: 100,
            color: "cyan",
            skipCommandFlag: false,
        },
        hazards: [
            { type: "SHOCK", pos: { x: 0, y: 1 } },
            { type: "SHOCK", pos: { x: 0, y: 2 } }
        ],
        walls: [],
        coins: [],
    },
    "magnet-pull": {
        playerRobot: {
            id: "guest-player",
            name: "GUEST_OP",
            position: { x: 5, y: 5 },
            facing: types_1.Direction.SOUTH,
            team: types_1.Team.PLAYER,
            coins: 0,
            currentHp: 100,
            maxHp: 100,
            color: "cyan",
            skipCommandFlag: false,
        },
        hazards: [{ type: "MAGNET", pos: { x: 5, y: 6 } }],
        walls: [],
        coins: [],
    },
    "conveyor-velocity": {
        playerRobot: {
            id: "guest-player",
            name: "GUEST_OP",
            position: { x: 0, y: 0 },
            facing: types_1.Direction.EAST,
            team: types_1.Team.PLAYER,
            coins: 0,
            currentHp: 100,
            maxHp: 100,
            color: "cyan",
            skipCommandFlag: false,
        },
        hazards: [
            { type: "EXPRESS_CONVEYOR", pos: { x: 1, y: 0 }, dir: types_1.Direction.EAST },
            { type: "CONVEYOR", pos: { x: 3, y: 0 }, dir: types_1.Direction.EAST },
        ],
        walls: [],
        coins: [],
    },
};
