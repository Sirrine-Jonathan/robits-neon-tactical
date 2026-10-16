import { describe, expect, it, vi } from 'vitest';
import { resolveInstantHazards } from './rules';
import { Direction, Team, type Hazard, type RobotState } from '../types';

const robotAt = (x = 1, y = 1): RobotState => ({
  id: 'r1', name: 'Robot', team: Team.PLAYER, position: { x, y },
  facing: Direction.EAST, maxHp: 5, currentHp: 5, coins: 0,
  color: 'cyan', skipCommandFlag: false,
});
const stateFor = (robot: RobotState, hazards: Hazard[], gridSize = 6) => ({
  walls: [], hazards, allRobots: [robot], coins: [], turnCount: 1, gridSize,
});

describe('instant hazard extraction behavior', () => {
  it('keeps same-direction normal conveyors at one tile per hazard', () => {
    const robot = robotAt();
    const snapshot = vi.fn();
    resolveInstantHazards(robot, stateFor(robot, [
      { type: 'CONVEYOR', pos: { x: 1, y: 1 }, dir: Direction.EAST },
      { type: 'CONVEYOR', pos: { x: 2, y: 1 }, dir: Direction.EAST },
    ]), snapshot);
    expect(robot.position).toEqual({ x: 3, y: 1 });
    expect(snapshot.mock.calls).toEqual([
      ['Conveyor Slide', 'r1', 'CONVEYOR', 'ON_MOVE'],
      ['Conveyor Slide', 'r1', 'CONVEYOR', 'ON_MOVE'],
    ]);
  });

  it('stops after a warp and preserves caller snapshot phase', () => {
    const robot = robotAt();
    const snapshot = vi.fn();
    resolveInstantHazards(robot, stateFor(robot, [
      { type: 'WARP', pos: { x: 1, y: 1 } },
      { type: 'WARP', pos: { x: 3, y: 1 } },
      { type: 'CONVEYOR', pos: { x: 3, y: 1 }, dir: Direction.EAST },
    ]), snapshot, Direction.EAST, 'GLOBAL_TURN_END');
    expect(robot.position).toEqual({ x: 3, y: 1 });
    expect(snapshot.mock.calls).toEqual([['Teleported', 'r1', 'WARP', 'GLOBAL_TURN_END']]);
  });

  it('uses incoming slick momentum and respects dynamic board bounds', () => {
    const robot = robotAt(1, 2);
    const snapshot = vi.fn();
    resolveInstantHazards(robot, stateFor(robot, [
      { type: 'SLICK', pos: { x: 1, y: 2 } },
      { type: 'SLICK', pos: { x: 1, y: 3 } },
    ], 4), snapshot, Direction.SOUTH);
    expect(robot.position).toEqual({ x: 1, y: 3 });
    expect(snapshot).toHaveBeenCalledTimes(1);
  });
});
