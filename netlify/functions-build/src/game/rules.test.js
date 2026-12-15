"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const rules_1 = require("./rules");
const types_1 = require("../types");
const mockSnapshot = vitest_1.vi.fn();
const createBaseRobot = (pos = { x: 0, y: 0 }) => ({
    id: 'test-robit',
    name: 'TEST',
    team: types_1.Team.PLAYER,
    position: pos,
    facing: types_1.Direction.SOUTH,
    coins: 0,
    currentHp: 100,
    maxHp: 100,
    color: 'cyan',
    skipCommandFlag: false
});
(0, vitest_1.describe)('Hazard Logic Unit Tests', () => {
    (0, vitest_1.describe)('processRobotMove', () => {
        (0, vitest_1.it)('should execute standard conveyor (1 tile)', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards = [{ type: 'CONVEYOR', pos: { x: 0, y: 1 }, dir: types_1.Direction.SOUTH }];
            (0, rules_1.processRobotMove)(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 0, y: 2 });
        });
        (0, vitest_1.it)('should combine movement for same-direction standard conveyors', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards = [
                { type: 'CONVEYOR', pos: { x: 0, y: 1 }, dir: types_1.Direction.SOUTH },
                { type: 'CONVEYOR', pos: { x: 0, y: 2 }, dir: types_1.Direction.SOUTH }
            ];
            (0, rules_1.processRobotMove)(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 0, y: 3 });
        });
        (0, vitest_1.it)('should apply friction for opposite-direction conveyors', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards = [
                { type: 'CONVEYOR', pos: { x: 0, y: 1 }, dir: types_1.Direction.SOUTH },
                { type: 'CONVEYOR', pos: { x: 0, y: 2 }, dir: types_1.Direction.NORTH }
            ];
            (0, rules_1.processRobotMove)(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 0, y: 1 });
        });
        (0, vitest_1.it)('should stop after 1 tile on perpendicular conveyor interaction', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards = [
                { type: 'CONVEYOR', pos: { x: 0, y: 1 }, dir: types_1.Direction.SOUTH },
                { type: 'CONVEYOR', pos: { x: 0, y: 2 }, dir: types_1.Direction.EAST }
            ];
            (0, rules_1.processRobotMove)(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 1, y: 2 });
        });
        (0, vitest_1.it)('should execute oil slick (momentum slide)', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            robot.facing = types_1.Direction.EAST; // Facing East
            const hazards = [{ type: 'SLICK', pos: { x: 1, y: 0 } }];
            (0, rules_1.processRobotMove)(robot, { x: 1, y: 0 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            // Move to (1,0) -> Slick slides 1 extra tile in facing direction (East) to (2,0)
            (0, vitest_1.expect)(robot.position).toEqual({ x: 2, y: 0 });
        });
        (0, vitest_1.it)('should execute warp teleportation', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards = [
                { type: 'WARP', pos: { x: 1, y: 1 }, targetPos: { x: 5, y: 5 } },
                { type: 'WARP', pos: { x: 5, y: 5 }, targetPos: { x: 1, y: 1 } }
            ];
            (0, rules_1.processRobotMove)(robot, { x: 1, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 5, y: 5 });
        });
        (0, vitest_1.it)('should apply system shock skip command flag', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards = [{ type: 'SHOCK', pos: { x: 1, y: 1 } }];
            (0, rules_1.processRobotMove)(robot, { x: 1, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            (0, vitest_1.expect)(robot.skipCommandFlag).toBe(true);
        });
        (0, vitest_1.it)('should recursively apply instant hazards (conveyor -> rotator -> slick)', () => {
            const robot = createBaseRobot({ x: 0, y: 0 }); // Start at (0,0)
            robot.facing = types_1.Direction.EAST; // Robot faces East initially
            const hazards = [
                // Conveyor moves East from (1,0)
                { type: 'CONVEYOR', pos: { x: 1, y: 0 }, dir: types_1.Direction.EAST },
                // Instant Rotator CW at (2,0)
                { type: 'INSTANT_ROTATOR_CW', pos: { x: 2, y: 0 } },
                // Slick at (2,0)
                { type: 'SLICK', pos: { x: 2, y: 0 } }
            ];
            // Robot moves to (1,0)
            (0, rules_1.processRobotMove)(robot, { x: 1, y: 0 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            // Expected sequence:
            // 1. Robot moves to (1,0)
            // 2. Conveyor at (1,0) pushes robot to (2,0). Momentum = EAST.
            // 3. Robot is now at (2,0). Instant Rotator CW at (2,0) rotates robot from EAST (1) to SOUTH (2).
            // 4. Robot is still at (2,0). Slick at (2,0) slides robot using MOMENTUM (EAST) to (3,0).
            //    (Momentum overrides facing for Slicks)
            (0, vitest_1.expect)(robot.position).toEqual({ x: 3, y: 0 });
            (0, vitest_1.expect)(robot.facing).toEqual(types_1.Direction.SOUTH);
        });
        (0, vitest_1.it)('should stop conveyor movement when hitting a wall', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards = [{ type: 'CONVEYOR', pos: { x: 0, y: 1 }, dir: types_1.Direction.SOUTH }];
            const walls = [{ x: 0, y: 2 }];
            (0, rules_1.processRobotMove)(robot, { x: 0, y: 1 }, {
                walls, hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            // The conveyor cannot move the robot into the wall.
            (0, vitest_1.expect)(robot.position).toEqual({ x: 0, y: 1 });
        });
        (0, vitest_1.it)('should stop conveyor movement when hitting another robot', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const robot2 = createBaseRobot({ x: 0, y: 2 });
            robot2.id = 'robot2';
            const hazards = [{ type: 'CONVEYOR', pos: { x: 0, y: 1 }, dir: types_1.Direction.SOUTH }];
            (0, rules_1.processRobotMove)(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot, robot2], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            // The conveyor cannot move the robot into the other robot.
            (0, vitest_1.expect)(robot.position).toEqual({ x: 0, y: 1 });
        });
        (0, vitest_1.it)('should not process further hazards immediately after a warp', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards = [
                { type: 'WARP', pos: { x: 1, y: 1 }, targetPos: { x: 5, y: 5 } },
                { type: 'WARP', pos: { x: 5, y: 5 }, targetPos: { x: 1, y: 1 } },
                { type: 'CONVEYOR', pos: { x: 5, y: 5 }, dir: types_1.Direction.SOUTH }
            ];
            (0, rules_1.processRobotMove)(robot, { x: 1, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            // Move to (1,1) -> Warp to (5,5). 
            // Even though (5,5) has a conveyor, it should stop after warping per current implementation.
            (0, vitest_1.expect)(robot.position).toEqual({ x: 5, y: 5 });
        });
    });
    (0, vitest_1.describe)('resolveMagnets', () => {
        (0, vitest_1.it)('should pull adjacent robots toward magnet', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards = [{ type: 'MAGNET', pos: { x: 1, y: 2 } }];
            // Magnets are resolved via resolveMagnets, not applyEndOfTurnRules
            (0, rules_1.resolveMagnets)({
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 1, y: 2 });
        });
        (0, vitest_1.it)('should not pull robot if magnet tile is occupied', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const robot2 = createBaseRobot({ x: 1, y: 2 });
            robot2.id = 'robot2';
            const hazards = [{ type: 'MAGNET', pos: { x: 1, y: 2 } }];
            (0, rules_1.resolveMagnets)({
                walls: [], hazards, allRobots: [robot, robot2], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 1, y: 1 });
        });
        (0, vitest_1.it)('should not pull robot if magnet tile is a wall', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards = [{ type: 'MAGNET', pos: { x: 1, y: 2 } }];
            const walls = [{ x: 1, y: 2 }];
            (0, rules_1.resolveMagnets)({
                walls, hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 1, y: 1 });
        });
    });
    (0, vitest_1.describe)('applyEndOfTurnRules', () => {
        (0, vitest_1.it)('should rotate robot clockwise on CW rotator', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            robot.facing = types_1.Direction.NORTH; // 0
            const hazards = [{ type: 'ROTATOR', pos: { x: 1, y: 1 }, clockwise: true }];
            (0, rules_1.applyEndOfTurnRules)([robot], {
                walls: [], hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);
            (0, vitest_1.expect)(robot.facing).toBe(types_1.Direction.EAST); // 1
        });
        (0, vitest_1.it)('should push robot on end-of-turn pusher', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards = [{ type: 'PUSHER', pos: { x: 1, y: 1 }, dir: types_1.Direction.EAST }];
            (0, rules_1.applyEndOfTurnRules)([robot], {
                walls: [], hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 2, y: 1 });
        });
        (0, vitest_1.it)('should not push robot into a wall', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards = [{ type: 'PUSHER', pos: { x: 1, y: 1 }, dir: types_1.Direction.EAST }];
            const walls = [{ x: 2, y: 1 }];
            (0, rules_1.applyEndOfTurnRules)([robot], {
                walls, hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 1, y: 1 });
        });
        (0, vitest_1.it)('should not push robot into another robot', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const robot2 = createBaseRobot({ x: 2, y: 1 });
            robot2.id = 'robot2';
            const hazards = [{ type: 'PUSHER', pos: { x: 1, y: 1 }, dir: types_1.Direction.EAST }];
            (0, rules_1.applyEndOfTurnRules)([robot, robot2], {
                walls: [], hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 1, y: 1 });
        });
    });
});
