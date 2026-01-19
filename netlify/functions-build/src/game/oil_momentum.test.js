"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const rules_1 = require("./rules");
const types_1 = require("../../types");
const mockSnapshot = vitest_1.vi.fn();
const createBaseRobot = (pos = { x: 0, y: 0 }, facing = types_1.Direction.SOUTH) => ({
    id: 'test-robit',
    name: 'TEST',
    team: types_1.Team.PLAYER,
    position: pos,
    facing: facing,
    coins: 0,
    currentHp: 100,
    maxHp: 100,
    color: 'cyan',
    skipCommandFlag: false
});
(0, vitest_1.describe)('Oil Momentum Logic', () => {
    (0, vitest_1.describe)('Pusher -> Oil Slick', () => {
        (0, vitest_1.it)('should slide in direction of push, NOT facing', () => {
            // Setup: Robot at (1,1) facing EAST
            const robot = createBaseRobot({ x: 1, y: 1 }, types_1.Direction.EAST);
            // Pusher at (1,1) pushes SOUTH
            // Oil Slick at (1,2)
            const hazards = [
                { type: 'PUSHER', pos: { x: 1, y: 1 }, dir: types_1.Direction.SOUTH },
                { type: 'SLICK', pos: { x: 1, y: 2 } }
            ];
            // Execute end of turn rules
            (0, rules_1.applyEndOfTurnRules)([robot], {
                walls: [], hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);
            // Expected sequence:
            // 1. Pusher moves robot SOUTH to (1,2).
            // 2. Slick at (1,2) sees robot arrived from North (moving South).
            // 3. Slick slides robot SOUTH to (1,3).
            // Current wrong behavior would slide EAST to (2,2) because robot is facing EAST.
            (0, vitest_1.expect)(robot.position).toEqual({ x: 1, y: 3 });
        });
    });
    (0, vitest_1.describe)('Conveyor -> Oil Slick', () => {
        (0, vitest_1.it)('should slide in direction of conveyor, NOT facing', () => {
            // Setup: Robot at (0,1) facing NORTH
            const robot = createBaseRobot({ x: 0, y: 1 }, types_1.Direction.NORTH);
            // Conveyor at (0,0) pushes SOUTH
            // Oil Slick at (0,1)
            const hazards = [
                { type: 'CONVEYOR', pos: { x: 0, y: 0 }, dir: types_1.Direction.SOUTH },
                { type: 'SLICK', pos: { x: 0, y: 1 } }
            ];
            // Robot moves NORTH onto conveyor at (0,0).
            (0, rules_1.processRobotMove)(robot, { x: 0, y: 0 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            // Expected sequence:
            // 1. Robot moves from (0,1) to (0,0). MoveDir = NORTH.
            // 2. Conveyor at (0,0) moves robot SOUTH to (0,1). Momentum = SOUTH.
            // 3. Slick at (0,1) sees robot arrived. Momentum is SOUTH.
            // 4. Slick slides robot SOUTH to (0,2).
            // If it used Facing (NORTH), it would slide NORTH to (0,0) (and loop? or stop).
            // If it used MoveDir (NORTH), it would slide NORTH.
            // It MUST use Conveyor Momentum (SOUTH).
            (0, vitest_1.expect)(robot.position).toEqual({ x: 0, y: 2 });
        });
    });
    (0, vitest_1.describe)('Magnet -> Oil Slick', () => {
        (0, vitest_1.it)('should NOT slide when pulled onto a magnet tile that also has oil', () => {
            // Setup: Robot at (0,0) facing NORTH
            const robot = createBaseRobot({ x: 0, y: 0 }, types_1.Direction.NORTH);
            // Magnet at (1,1)
            // Oil Slick at (1,1)
            const hazards = [
                { type: 'MAGNET', pos: { x: 1, y: 1 } },
                { type: 'SLICK', pos: { x: 1, y: 1 } }
            ];
            // Execute magnet resolution
            (0, rules_1.resolveMagnets)({
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            // Correct Behavior (per user feedback):
            // Magnet pulls to itself and robot STOPS there, even if there is oil.
            (0, vitest_1.expect)(robot.position).toEqual({ x: 1, y: 1 });
        });
    });
    (0, vitest_1.describe)('Move -> Oil Slick', () => {
        (0, vitest_1.it)('should use movement momentum (not facing) when backing up onto slick', () => {
            // Setup: Robot at (2,1) facing EAST
            const robot = createBaseRobot({ x: 2, y: 1 }, types_1.Direction.EAST);
            // Slick at (1,1)
            const hazards = [
                { type: 'SLICK', pos: { x: 1, y: 1 } }
            ];
            // Manually simulate a "Back Up" move (WEST) to (1,1).
            (0, rules_1.processRobotMove)(robot, { x: 1, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            // If momentum WEST preserved: Ends at (0,1).
            // If facing EAST used: Ends at (2,1) (slides back).
            (0, vitest_1.expect)(robot.position).toEqual({ x: 0, y: 1 });
        });
    });
});
