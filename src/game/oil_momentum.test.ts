import { describe, it, expect, vi } from 'vitest';
import { processRobotMove, applyEndOfTurnRules } from './rules';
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
            // Setup: Robot at (0,0) facing EAST
            const robot = createBaseRobot({ x: 0, y: 0 }, Direction.EAST);
            
            // Conveyor at (0,0) pushes SOUTH
            // Oil Slick at (0,1)
            const hazards: Hazard[] = [
                { type: 'CONVEYOR', pos: { x: 0, y: 0 }, dir: Direction.SOUTH },
                { type: 'SLICK', pos: { x: 0, y: 1 } }
            ];
            
            // Robot moves onto conveyor (or starts there).
            // For simplicity, let's say we process a move 'STAY' or just process move to (0,0).
            // processRobotMove handles instant hazards like Conveyors immediately.
            
            processRobotMove(robot, { x: 0, y: 0 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true
            }, mockSnapshot);

            // Expected sequence:
            // 1. Robot is at (0,0).
            // 2. Conveyor moves robot SOUTH to (0,1).
            // 3. Slick at (0,1) sees robot arrived from North (moving South).
            // 4. Slick slides robot SOUTH to (0,2).

            // Current wrong behavior would slide EAST to (1,1) because robot is facing EAST.

            expect(robot.position).toEqual({ x: 0, y: 2 });
        });
    });
});
