import { describe, it, expect, vi } from 'vitest';
import { processRobotMove, applyEndOfTurnRules } from './rules.js';
import { RobotState, Team, Direction, Hazard } from '../../types.js';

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
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 0, y: 2 });
        });

        it('should execute express conveyor (2 tiles)', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [{ type: 'EXPRESS_CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.SOUTH }];
            
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true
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
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true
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
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true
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
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true
            }, mockSnapshot);

            // Move to (0,1) -> Hits perpendicular at (0,2). Express should only push 1 tile.
            expect(robot.position).toEqual({ x: 0, y: 2 });
        });

        it('should execute oil slick (momentum slide)', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            robot.facing = Direction.EAST; // Facing East
            const hazards: Hazard[] = [{ type: 'SLICK', pos: { x: 1, y: 0 } }];
            
            processRobotMove(robot, { x: 1, y: 0 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true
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
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 5, y: 5 });
        });

        it('should apply system shock skip command flag', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [{ type: 'SHOCK', pos: { x: 1, y: 1 } }];
            
            processRobotMove(robot, { x: 1, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true
            }, mockSnapshot);

            expect(robot.skipCommandFlag).toBe(true);
        });

        it('should skip the next move when skipCommandFlag is true', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            robot.skipCommandFlag = true;
            
            const result = processRobotMove(robot, { x: 1, y: 2 }, {
                walls: [], hazards: [], allRobots: [robot], coins: [], isTest: true
            }, mockSnapshot);

            // Position should NOT change
            expect(robot.position).toEqual({ x: 1, y: 1 });
            // Flag should be reset
            expect(robot.skipCommandFlag).toBe(false);
            expect(result.success).toBe(true);
        });
    });

    describe('applyEndOfTurnRules', () => {
        it('should pull adjacent robots toward magnet', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards: Hazard[] = [{ type: 'MAGNET', pos: { x: 1, y: 2 } }];
            
            applyEndOfTurnRules([robot], {
                walls: [], hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 1, y: 2 });
        });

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
    });
});
