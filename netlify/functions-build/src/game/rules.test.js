"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const rules_1 = require("./rules");
const types_1 = require("../types");
const mockSnapshot = vitest_1.vi.fn();
const vitest_2 = require("vitest");
(0, vitest_2.beforeEach)(() => mockSnapshot.mockClear());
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
        (0, vitest_1.it)('has no global turn-end hazards and clears leftover shock', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            robot.facing = types_1.Direction.NORTH;
            robot.skipCommandFlag = true;
            // Legacy saved-board hazards are inert here (executeTurn
            // also drops them from the board entirely).
            const hazards = [
                { type: 'ROTATOR', pos: { x: 1, y: 1 }, clockwise: true },
                { type: 'PUSHER', pos: { x: 1, y: 1 }, dir: types_1.Direction.EAST },
                { type: 'SCRAMBLER', pos: { x: 1, y: 1 } },
            ];
            (0, rules_1.applyEndOfTurnRules)([robot], {
                walls: [], hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 1, y: 1 });
            (0, vitest_1.expect)(robot.facing).toBe(types_1.Direction.NORTH);
            (0, vitest_1.expect)(robot.skipCommandFlag).toBe(false);
        });
    });
    (0, vitest_1.describe)('resolveMagnets once-per-turn tracking', () => {
        (0, vitest_1.it)('pulls each robot at most once when given the pulled set', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards = [{ type: 'MAGNET', pos: { x: 1, y: 2 } }];
            const pulled = new Set();
            const state = {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            };
            (0, rules_1.resolveMagnets)(state, mockSnapshot, 'AFTER_ROBOT_COMMAND', pulled);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 1, y: 2 });
            // Robot steps back adjacent; a second sweep must not pull.
            robot.position = { x: 1, y: 1 };
            (0, rules_1.resolveMagnets)(state, mockSnapshot, 'AFTER_ROBOT_COMMAND', pulled);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 1, y: 1 });
        });
    });
    (0, vitest_1.describe)('hazard edge cases', () => {
        (0, vitest_1.it)('stops a conveyor cycle instead of orbiting it (saved/custom boards)', () => {
            const robot = createBaseRobot({ x: 0, y: 1 });
            robot.facing = types_1.Direction.EAST;
            const hazards = [
                { type: 'CONVEYOR', pos: { x: 1, y: 1 }, dir: types_1.Direction.EAST },
                { type: 'CONVEYOR', pos: { x: 2, y: 1 }, dir: types_1.Direction.SOUTH },
                { type: 'CONVEYOR', pos: { x: 2, y: 2 }, dir: types_1.Direction.WEST },
                { type: 'CONVEYOR', pos: { x: 1, y: 2 }, dir: types_1.Direction.NORTH },
            ];
            (0, rules_1.processRobotMove)(robot, { x: 1, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            // One trip around the loop, stopping before re-entering
            // the first belt instead of cycling until the loop cap.
            (0, vitest_1.expect)(robot.position).toEqual({ x: 1, y: 2 });
            const slides = mockSnapshot.mock.calls.filter((c) => c[0] === 'Conveyor Slide');
            (0, vitest_1.expect)(slides).toHaveLength(3);
        });
        (0, vitest_1.it)('applies co-located hazards in array order, then evaluates the destination tile', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            robot.facing = types_1.Direction.EAST;
            const hazards = [
                { type: 'CONVEYOR', pos: { x: 1, y: 0 }, dir: types_1.Direction.EAST },
                { type: 'SLICK', pos: { x: 1, y: 0 } },
            ];
            (0, rules_1.processRobotMove)(robot, { x: 1, y: 0 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            // Conveyor (1,0)->(2,0) sets east momentum, then the
            // co-located slick still applies and slides to (3,0).
            (0, vitest_1.expect)(robot.position).toEqual({ x: 3, y: 0 });
        });
        (0, vitest_1.it)('shared adjacent tile: topmost magnet wins, occupied winner lets the next magnet pull', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards = [
                { type: 'MAGNET', pos: { x: 1, y: 2 } },
                { type: 'MAGNET', pos: { x: 2, y: 1 } },
            ];
            const pulled = new Set();
            (0, rules_1.resolveMagnets)({ walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1 }, mockSnapshot, 'AFTER_ROBOT_COMMAND', pulled);
            // (2,1) is row 1, (1,2) is row 2: topmost wins regardless
            // of hazards-array order, and no second pull chains.
            (0, vitest_1.expect)(robot.position).toEqual({ x: 2, y: 1 });
            const robot2 = createBaseRobot({ x: 1, y: 1 });
            const blocker = createBaseRobot({ x: 2, y: 1 });
            blocker.id = 'blocker';
            (0, rules_1.resolveMagnets)({ walls: [], hazards, allRobots: [robot2, blocker], coins: [], isTest: true, turnCount: 1 }, mockSnapshot, 'AFTER_ROBOT_COMMAND', new Set());
            (0, vitest_1.expect)(robot2.position).toEqual({ x: 1, y: 2 });
        });
        (0, vitest_1.it)('adjacent magnets never chain-pull the same robot in one turn', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards = [
                { type: 'MAGNET', pos: { x: 2, y: 1 } },
                { type: 'MAGNET', pos: { x: 3, y: 1 } },
            ];
            const pulled = new Set();
            const state = { walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1 };
            (0, rules_1.resolveMagnets)(state, mockSnapshot, 'AFTER_ROBOT_COMMAND', pulled);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 2, y: 1 });
            (0, rules_1.resolveMagnets)(state, mockSnapshot, 'AFTER_ROBOT_COMMAND', pulled);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 2, y: 1 });
        });
        (0, vitest_1.it)('narrates why a move, conveyor, oil, and warp did nothing', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            robot.facing = types_1.Direction.EAST;
            (0, rules_1.processRobotMove)(robot, { x: 1, y: 0 }, {
                walls: [{ x: 1, y: 0 }], hazards: [], allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            (0, vitest_1.expect)(mockSnapshot.mock.calls.map((c) => c[0])).toContain('Move blocked by wall');
            const belt = createBaseRobot({ x: 0, y: 0 });
            belt.facing = types_1.Direction.EAST;
            (0, rules_1.processRobotMove)(belt, { x: 1, y: 0 }, {
                walls: [{ x: 2, y: 0 }],
                hazards: [{ type: 'CONVEYOR', pos: { x: 1, y: 0 }, dir: types_1.Direction.EAST }],
                allRobots: [belt], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            (0, vitest_1.expect)(belt.position).toEqual({ x: 1, y: 0 });
            (0, vitest_1.expect)(mockSnapshot.mock.calls.map((c) => c[0])).toContain('Conveyor blocked by wall');
            const headOn = createBaseRobot({ x: 0, y: 0 });
            headOn.facing = types_1.Direction.EAST;
            (0, rules_1.processRobotMove)(headOn, { x: 1, y: 0 }, {
                walls: [],
                hazards: [
                    { type: 'CONVEYOR', pos: { x: 1, y: 0 }, dir: types_1.Direction.EAST },
                    { type: 'CONVEYOR', pos: { x: 2, y: 0 }, dir: types_1.Direction.WEST },
                ],
                allRobots: [headOn], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            (0, vitest_1.expect)(mockSnapshot.mock.calls.map((c) => c[0])).toContain('Conveyor held by head-on belt');
            const warp = createBaseRobot({ x: 0, y: 0 });
            warp.facing = types_1.Direction.EAST;
            const occupant = createBaseRobot({ x: 5, y: 5 });
            occupant.id = 'occupant';
            (0, rules_1.processRobotMove)(warp, { x: 1, y: 0 }, {
                walls: [],
                hazards: [
                    { type: 'WARP', pos: { x: 1, y: 0 } },
                    { type: 'WARP', pos: { x: 5, y: 5 } },
                ],
                allRobots: [warp, occupant], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            (0, vitest_1.expect)(warp.position).toEqual({ x: 1, y: 0 });
            (0, vitest_1.expect)(mockSnapshot.mock.calls.map((c) => c[0])).toContain('Warp blocked: no available warp tile');
        });
        (0, vitest_1.it)('narrates a blocked magnet pull once per robot per turn', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const blocker = createBaseRobot({ x: 2, y: 1 });
            blocker.id = 'blocker';
            const hazards = [{ type: 'MAGNET', pos: { x: 2, y: 1 } }];
            const notified = new Set();
            const state = { walls: [], hazards, allRobots: [robot, blocker], coins: [], isTest: true, turnCount: 1 };
            (0, rules_1.resolveMagnets)(state, mockSnapshot, 'AFTER_ROBOT_COMMAND', new Set(), notified);
            (0, rules_1.resolveMagnets)(state, mockSnapshot, 'AFTER_ROBOT_COMMAND', new Set(), notified);
            const blocked = mockSnapshot.mock.calls.filter((c) => c[0] === 'Magnet pull blocked: tile occupied');
            (0, vitest_1.expect)(blocked).toHaveLength(1);
            (0, vitest_1.expect)(robot.position).toEqual({ x: 1, y: 1 });
        });
        (0, vitest_1.it)('multiple robots adjacent to one magnet: player order gets the tile', () => {
            const first = createBaseRobot({ x: 1, y: 1 });
            const second = createBaseRobot({ x: 3, y: 1 });
            second.id = 'second';
            const hazards = [{ type: 'MAGNET', pos: { x: 2, y: 1 } }];
            (0, rules_1.resolveMagnets)({ walls: [], hazards, allRobots: [first, second], coins: [], isTest: true, turnCount: 1 }, mockSnapshot, 'AFTER_ROBOT_COMMAND', new Set());
            (0, vitest_1.expect)(first.position).toEqual({ x: 2, y: 1 });
            (0, vitest_1.expect)(second.position).toEqual({ x: 3, y: 1 });
        });
    });
});
