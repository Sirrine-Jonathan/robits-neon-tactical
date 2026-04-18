import { describe, it, expect, vi } from 'vitest';
import { processRobotMove, applyEndOfTurnRules } from './rules';
import { RobotState, Team, Direction, Hazard, Position } from '../../types';
import { GRID_SIZE } from '../../constants';

const mockSnapshot = vi.fn();

const createBaseRobot = (id: string, pos = { x: 0, y: 0 }): RobotState => ({
    id,
    name: 'TEST-' + id,
    team: Team.PLAYER,
    position: pos,
    facing: Direction.SOUTH,
    coins: 0,
    currentHp: 100,
    maxHp: 100,
    color: 'cyan',
    skipCommandFlag: false
});

describe('Boundary and Collision Logic Tests', () => {
    describe('processRobotMove - Boundaries', () => {
        it('should block move off NORTH boundary', () => {
            const robot = createBaseRobot('r1', { x: 5, y: 0 });
            const result = processRobotMove(robot, { x: 5, y: -1 }, {
                walls: [], hazards: [], allRobots: [robot], coins: [], turnCount: 1
            }, mockSnapshot);

            expect(result.success).toBe(false);
            expect(robot.position).toEqual({ x: 5, y: 0 });
        });

        it('should block move off SOUTH boundary', () => {
            const robot = createBaseRobot('r1', { x: 5, y: GRID_SIZE - 1 });
            const result = processRobotMove(robot, { x: 5, y: GRID_SIZE }, {
                walls: [], hazards: [], allRobots: [robot], coins: [], turnCount: 1
            }, mockSnapshot);

            expect(result.success).toBe(false);
            expect(robot.position).toEqual({ x: 5, y: GRID_SIZE - 1 });
        });

        it('should block move off WEST boundary', () => {
            const robot = createBaseRobot('r1', { x: 0, y: 5 });
            const result = processRobotMove(robot, { x: -1, y: 5 }, {
                walls: [], hazards: [], allRobots: [robot], coins: [], turnCount: 1
            }, mockSnapshot);

            expect(result.success).toBe(false);
            expect(robot.position).toEqual({ x: 0, y: 5 });
        });

        it('should block move off EAST boundary', () => {
            const robot = createBaseRobot('r1', { x: GRID_SIZE - 1, y: 5 });
            const result = processRobotMove(robot, { x: GRID_SIZE, y: 5 }, {
                walls: [], hazards: [], allRobots: [robot], coins: [], turnCount: 1
            }, mockSnapshot);

            expect(result.success).toBe(false);
            expect(robot.position).toEqual({ x: GRID_SIZE - 1, y: 5 });
        });
    });

    describe('processRobotMove - Robot Collisions', () => {
        it('should block move into another robot', () => {
            const robot1 = createBaseRobot('r1', { x: 5, y: 5 });
            const robot2 = createBaseRobot('r2', { x: 5, y: 6 });
            const result = processRobotMove(robot1, { x: 5, y: 6 }, {
                walls: [], hazards: [], allRobots: [robot1, robot2], coins: [], turnCount: 1
            }, mockSnapshot);

            expect(result.success).toBe(false);
            expect(robot1.position).toEqual({ x: 5, y: 5 });
        });
    });

    describe('Hazard Recursive Movement - Boundaries and Collisions', () => {
        it('should stop conveyor at board boundary', () => {
            const robot = createBaseRobot('r1', { x: 0, y: 1 });
            const hazards: Hazard[] = [
                { type: 'EXPRESS_CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.NORTH }
            ];
            
            // Move to (0,1) -> Express conveyor wants to move 2 tiles NORTH to (0,-1).
            // Should stop at (0,0).
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], turnCount: 1
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 0, y: 0 });
        });

        it('should stop conveyor when hitting another robot', () => {
            const robot1 = createBaseRobot('r1', { x: 5, y: 4 });
            const robot2 = createBaseRobot('r2', { x: 5, y: 2 });
            const hazards: Hazard[] = [
                { type: 'EXPRESS_CONVEYOR', pos: { x: 5, y: 4 }, dir: Direction.NORTH }
            ];
            
            // Move to (5,4) -> Express conveyor wants to move 2 tiles NORTH to (5,2).
            // (5,2) is occupied by robot2. Should stop at (5,3).
            processRobotMove(robot1, { x: 5, y: 4 }, {
                walls: [], hazards, allRobots: [robot1, robot2], coins: [], turnCount: 1
            }, mockSnapshot);

            expect(robot1.position).toEqual({ x: 5, y: 3 });
        });

        it('should stop slick slide at board boundary', () => {
            const robot = createBaseRobot('r1', { x: 0, y: 1 });
            robot.facing = Direction.NORTH;
            const hazards: Hazard[] = [
                { type: 'SLICK', pos: { x: 0, y: 0 } }
            ];
            
            // Move to (0,0) -> Slick slides 1 extra tile in facing direction (NORTH) to (0,-1).
            // Should stay at (0,0).
            processRobotMove(robot, { x: 0, y: 0 }, {
                walls: [], hazards, allRobots: [robot], coins: [], turnCount: 1
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 0, y: 0 });
        });

        it('should stop slick slide when hitting another robot', () => {
            const robot1 = createBaseRobot('r1', { x: 5, y: 5 });
            robot1.facing = Direction.SOUTH;
            const robot2 = createBaseRobot('r2', { x: 5, y: 6 });
            const hazards: Hazard[] = [
                { type: 'SLICK', pos: { x: 5, y: 5 } }
            ];
            
            // Move to (5,5) -> Slick wants to slide robot1 to (5,6).
            // (5,6) is occupied. Should stay at (5,5).
            processRobotMove(robot1, { x: 5, y: 5 }, {
                walls: [], hazards, allRobots: [robot1, robot2], coins: [], turnCount: 1
            }, mockSnapshot);

            expect(robot1.position).toEqual({ x: 5, y: 5 });
        });
    });

    describe('applyEndOfTurnRules - Pusher Collisions', () => {
        it('should stop pusher at board boundary', () => {
            const robot = createBaseRobot('r1', { x: 0, y: 0 });
            const hazards: Hazard[] = [
                { type: 'PUSHER', pos: { x: 0, y: 0 }, dir: Direction.NORTH }
            ];
            
            applyEndOfTurnRules([robot], {
                walls: [], hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 0, y: 0 });
        });

        it('should stop pusher when hitting another robot', () => {
            const robot1 = createBaseRobot('r1', { x: 5, y: 5 });
            const robot2 = createBaseRobot('r2', { x: 5, y: 4 });
            const hazards: Hazard[] = [
                { type: 'PUSHER', pos: { x: 5, y: 5 }, dir: Direction.NORTH }
            ];
            
            applyEndOfTurnRules([robot1, robot2], {
                walls: [], hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);

            expect(robot1.position).toEqual({ x: 5, y: 5 });
        });
    });
});
