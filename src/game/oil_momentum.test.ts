import { describe, it, expect, vi } from 'vitest';
import { processRobotMove, applyEndOfTurnRules, resolveMagnets } from './rules';
import { RobotState, Team, Direction, Hazard } from '../../types';

const mockSnapshot = vi.fn();

const createBaseRobot = (pos = { x: 0, y: 0 }, facing = Direction.SOUTH): RobotState => ({
    id: 'test-robit',
    name: 'TEST',
    team: Team.PLAYER,
    position: pos,
    facing: facing,
    coins: 0,
    currentHp: 100,
    maxHp: 100,
    color: 'cyan',
    skipCommandFlag: false
});

describe('Oil Momentum Logic', () => {
    describe('Pusher -> Oil Slick', () => {
        it('should slide in direction of push, NOT facing', () => {
            // Setup: Robot at (1,1) facing EAST
            const robot = createBaseRobot({ x: 1, y: 1 }, Direction.EAST);
            
            // Pusher at (1,1) pushes SOUTH
            // Oil Slick at (1,2)
            const hazards: Hazard[] = [
                { type: 'PUSHER', pos: { x: 1, y: 1 }, dir: Direction.SOUTH },
                { type: 'SLICK', pos: { x: 1, y: 2 } }
            ];
            
            // Execute end of turn rules
            applyEndOfTurnRules([robot], {
                walls: [], hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);

            // Expected sequence:
            // 1. Pusher moves robot SOUTH to (1,2).
            // 2. Slick at (1,2) sees robot arrived from North (moving South).
            // 3. Slick slides robot SOUTH to (1,3).
            
            // Current wrong behavior would slide EAST to (2,2) because robot is facing EAST.
            
            expect(robot.position).toEqual({ x: 1, y: 3 });
        });
    });

    describe('Conveyor -> Oil Slick', () => {
        it('should slide in direction of conveyor, NOT facing', () => {
            // Setup: Robot at (0,1) facing NORTH
            const robot = createBaseRobot({ x: 0, y: 1 }, Direction.NORTH);
            
            // Conveyor at (0,0) pushes SOUTH
            // Oil Slick at (0,1)
            const hazards: Hazard[] = [
                { type: 'CONVEYOR', pos: { x: 0, y: 0 }, dir: Direction.SOUTH },
                { type: 'SLICK', pos: { x: 0, y: 1 } }
            ];
            
            // Robot moves NORTH onto conveyor at (0,0).
            processRobotMove(robot, { x: 0, y: 0 }, {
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

            expect(robot.position).toEqual({ x: 0, y: 2 });
        });
    });

    describe('Magnet -> Oil Slick', () => {
        it('should NOT apply cardinal momentum on diagonal pull', () => {
            // Setup: Robot at (0,0) facing NORTH
            const robot = createBaseRobot({ x: 0, y: 0 }, Direction.NORTH);
            
            // Magnet at (1,1)
            // Oil Slick at (1,1)
            const hazards: Hazard[] = [
                { type: 'MAGNET', pos: { x: 1, y: 1 } },
                { type: 'SLICK', pos: { x: 1, y: 1 } }
            ];
            
            // Execute magnet resolution
            resolveMagnets({
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            // Correct Behavior:
            // Diagonal pull -> No cardinal momentum (undefined).
            // Slick sees undefined momentum -> Uses facing (NORTH).
            // Slides robot NORTH to (1,0).

            expect(robot.position).toEqual({ x: 1, y: 0 });
        });
    });

    describe('Move -> Oil Slick', () => {
        it('should use movement momentum (not facing) when backing up onto slick', () => {
            // Setup: Robot at (2,1) facing EAST
            const robot = createBaseRobot({ x: 2, y: 1 }, Direction.EAST);
            
            // Slick at (1,1)
            const hazards: Hazard[] = [
                { type: 'SLICK', pos: { x: 1, y: 1 } }
            ];
            
            // Manually simulate a "Back Up" move (WEST) to (1,1).
            processRobotMove(robot, { x: 1, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            
            // If momentum WEST preserved: Ends at (0,1).
            // If facing EAST used: Ends at (2,1) (slides back).
            
            expect(robot.position).toEqual({ x: 0, y: 1 });
        });
    });
});
