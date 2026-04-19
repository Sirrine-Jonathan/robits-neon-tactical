import { describe, it, expect, vi } from 'vitest';
import { processRobotMove, applyEndOfTurnRules, resolveMagnets } from './rules';
import { RobotState, Team, Direction, Hazard, Position } from '../../types';

const mockSnapshot = vi.fn();

const createBaseRobot = (pos = { x: 0, y: 0 }): RobotState => ({
    id: 'test-robit',
    name: 'TEST',
    team: Team.PLAYER,
    position: pos,
    facing: Direction.SOUTH,
    coins: 0,
    currentHp: 100,
    maxHp: 100,
    color: 'cyan',
    skipCommandFlag: false
});

describe('Hazard Logic Unit Tests', () => {
    describe('processRobotMove', () => {
        it('should execute standard conveyor (1 tile)', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [{ type: 'CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.SOUTH }];
            
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 0, y: 2 });
        });

        it('should execute express conveyor (2 tiles)', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [{ type: 'EXPRESS_CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.SOUTH }];
            
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 0, y: 3 });
        });

        it('should combine velocity for same-direction conveyors (Express -> Standard = 3 tiles)', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [
                { type: 'EXPRESS_CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.SOUTH },
                { type: 'CONVEYOR', pos: { x: 0, y: 3 }, dir: Direction.SOUTH }
            ];
            
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            // Move to (0,1) -> Express pushes 2 tiles to (0,3) -> Standard at (0,3) pushes 1 tile to (0,4)
            expect(robot.position).toEqual({ x: 0, y: 4 });
        });

        it('should apply friction for opposite-direction conveyors', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [
                { type: 'EXPRESS_CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.SOUTH },
                { type: 'CONVEYOR', pos: { x: 0, y: 2 }, dir: Direction.NORTH }
            ];
            
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            // Move to (0,1) -> Express (2) - Standard Friction (1) = 1 tile push to (0,2)
            expect(robot.position).toEqual({ x: 0, y: 2 });
        });

        it('should stop after 1 tile on perpendicular conveyor interaction', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [
                { type: 'EXPRESS_CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.SOUTH },
                { type: 'CONVEYOR', pos: { x: 0, y: 2 }, dir: Direction.EAST }
            ];
            
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 1, y: 2 });
        });

        it('should execute oil slick (momentum slide)', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            robot.facing = Direction.EAST; // Facing East
            const hazards: Hazard[] = [{ type: 'SLICK', pos: { x: 1, y: 0 } }];
            
            processRobotMove(robot, { x: 1, y: 0 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            // Move to (1,0) -> Slick slides 1 extra tile in facing direction (East) to (2,0)
            expect(robot.position).toEqual({ x: 2, y: 0 });
        });

        it('should execute warp teleportation', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [
                { type: 'WARP', pos: { x: 1, y: 1 }, targetPos: { x: 5, y: 5 } },
                { type: 'WARP', pos: { x: 5, y: 5 }, targetPos: { x: 1, y: 1 } }
            ];
            
            processRobotMove(robot, { x: 1, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 5, y: 5 });
        });

        it('should apply system shock skip command flag', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [{ type: 'SHOCK', pos: { x: 1, y: 1 } }];
            
            processRobotMove(robot, { x: 1, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            expect(robot.skipCommandFlag).toBe(true);
        });

        it('should recursively apply instant hazards (conveyor -> rotator -> slick)', () => {
            const robot = createBaseRobot({ x: 0, y: 0 }); // Start at (0,0)
            robot.facing = Direction.EAST; // Robot faces East initially

            const hazards: Hazard[] = [
                // Conveyor moves East from (1,0)
                { type: 'CONVEYOR', pos: { x: 1, y: 0 }, dir: Direction.EAST },
                // Instant Rotator CW at (2,0)
                { type: 'INSTANT_ROTATOR_CW', pos: { x: 2, y: 0 } },
                // Slick at (2,0)
                { type: 'SLICK', pos: { x: 2, y: 0 } }
            ];

            // Robot moves to (1,0)
            processRobotMove(robot, { x: 1, y: 0 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            // Expected sequence:
            // 1. Robot moves to (1,0)
            // 2. Conveyor at (1,0) pushes robot to (2,0). Momentum = EAST.
            // 3. Robot is now at (2,0). Instant Rotator CW at (2,0) rotates robot from EAST (1) to SOUTH (2).
            // 4. Robot is still at (2,0). Slick at (2,0) slides robot using MOMENTUM (EAST) to (3,0).
            //    (Momentum overrides facing for Slicks)
            
            expect(robot.position).toEqual({ x: 3, y: 0 });
            expect(robot.facing).toEqual(Direction.SOUTH);
        });

        it('should stop conveyor movement when hitting a wall', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [{ type: 'EXPRESS_CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.SOUTH }];
            const walls: Position[] = [{ x: 0, y: 2 }];
            
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls, hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            // Move to (0,1) -> Express conveyor wants to move 2 tiles to (0,3), but (0,2) is a wall.
            // So it should stay at (0,1).
            expect(robot.position).toEqual({ x: 0, y: 1 });
        });

        it('should stop conveyor movement when hitting another robot', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const robot2 = createBaseRobot({ x: 0, y: 2 });
            robot2.id = 'robot2';
            const hazards: Hazard[] = [{ type: 'EXPRESS_CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.SOUTH }];
            
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot, robot2], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            // Move to (0,1) -> Express conveyor wants to move 2 tiles to (0,3), but (0,2) is occupied.
            expect(robot.position).toEqual({ x: 0, y: 1 });
        });

        it('should not process further hazards immediately after a warp', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [
                { type: 'WARP', pos: { x: 1, y: 1 }, targetPos: { x: 5, y: 5 } },
                { type: 'WARP', pos: { x: 5, y: 5 }, targetPos: { x: 1, y: 1 } },
                { type: 'CONVEYOR', pos: { x: 5, y: 5 }, dir: Direction.SOUTH }
            ];
            
            processRobotMove(robot, { x: 1, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            // Move to (1,1) -> Warp to (5,5). 
            // Even though (5,5) has a conveyor, it should stop after warping per current implementation.
            expect(robot.position).toEqual({ x: 5, y: 5 });
        });
    });

    describe('resolveMagnets', () => {
        it('should pull adjacent robots toward magnet', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards: Hazard[] = [{ type: 'MAGNET', pos: { x: 1, y: 2 } }];
            
            // Magnets are resolved via resolveMagnets, not applyEndOfTurnRules
            resolveMagnets({
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 1, y: 2 });
        });

        it('should not pull robot if magnet tile is occupied', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const robot2 = createBaseRobot({ x: 1, y: 2 });
            robot2.id = 'robot2';
            const hazards: Hazard[] = [{ type: 'MAGNET', pos: { x: 1, y: 2 } }];
            
            resolveMagnets({
                walls: [], hazards, allRobots: [robot, robot2], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 1, y: 1 });
        });

        it('should not pull robot if magnet tile is a wall', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards: Hazard[] = [{ type: 'MAGNET', pos: { x: 1, y: 2 } }];
            const walls: Position[] = [{ x: 1, y: 2 }];
            
            resolveMagnets({
                walls, hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 1, y: 1 });
        });
    });

    describe('applyEndOfTurnRules', () => {
        it('should rotate robot clockwise on CW rotator', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            robot.facing = Direction.NORTH; // 0
            const hazards: Hazard[] = [{ type: 'ROTATOR', pos: { x: 1, y: 1 }, clockwise: true }];
            
            applyEndOfTurnRules([robot], {
                walls: [], hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);

            expect(robot.facing).toBe(Direction.EAST); // 1
        });

        it('should push robot on end-of-turn pusher', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards: Hazard[] = [{ type: 'PUSHER', pos: { x: 1, y: 1 }, dir: Direction.EAST }];
            
            applyEndOfTurnRules([robot], {
                walls: [], hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 2, y: 1 });
        });

        it('should not push robot into a wall', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards: Hazard[] = [{ type: 'PUSHER', pos: { x: 1, y: 1 }, dir: Direction.EAST }];
            const walls: Position[] = [{ x: 2, y: 1 }];
            
            applyEndOfTurnRules([robot], {
                walls, hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 1, y: 1 });
        });

        it('should not push robot into another robot', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const robot2 = createBaseRobot({ x: 2, y: 1 });
            robot2.id = 'robot2';
            const hazards: Hazard[] = [{ type: 'PUSHER', pos: { x: 1, y: 1 }, dir: Direction.EAST }];
            
            applyEndOfTurnRules([robot, robot2], {
                walls: [], hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 1, y: 1 });
        });
    });
});
