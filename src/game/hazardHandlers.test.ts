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
  it('conveyors are not instant hazards', () => {
    const robot = robotAt();
    const snapshot = vi.fn();
    resolveInstantHazards(robot, stateFor(robot, [
      { type: 'CONVEYOR', pos: { x: 1, y: 1 }, dir: Direction.EAST },
      { type: 'CONVEYOR', pos: { x: 2, y: 1 }, dir: Direction.EAST },
    ]), snapshot);
    expect(robot.position).toEqual({ x: 1, y: 1 });
    expect(snapshot.mock.calls).toEqual([]);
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
    // One slide, then the second slick narrates why it stops.
    expect(snapshot.mock.calls.map((c) => c[0])).toEqual([
      'Oil Slide',
      'Oil slide blocked by board edge',
    ]);
  });
});

// A tile may contain multiple hazards. Movement earlier in its dispatch must
// still trigger evaluation of the destination after the origin rotator runs.
describe('co-located movement and instant rotation', () => {
  for (const movement of ['CONVEYOR', 'SLICK'] as const) {
    for (const rotation of ['INSTANT_ROTATOR_CW', 'INSTANT_ROTATOR_CCW'] as const) {
      it(`continues the destination chain after ${movement} plus ${rotation}`, () => {
        const robot = robotAt();
        const snapshot = vi.fn();
        resolveInstantHazards(robot, stateFor(robot, [
          { type: movement, pos: { x: 1, y: 1 }, dir: Direction.EAST },
          { type: rotation, pos: { x: 1, y: 1 } },
          { type: 'SLICK', pos: { x: 2, y: 1 } },
        ]), snapshot, Direction.EAST, 'GLOBAL_TURN_END');
        if (movement === 'CONVEYOR') {
          // Belt waits for the register phase; rotator still applies.
          expect(robot.position).toEqual({ x: 1, y: 1 });
          expect(snapshot.mock.calls).toEqual([
            [rotation === 'INSTANT_ROTATOR_CW' ? 'Instant Rotate CW' : 'Instant Rotate CCW', 'r1', 'ROTATOR', 'GLOBAL_TURN_END'],
          ]);
        } else {
          expect(robot.position).toEqual({ x: 3, y: 1 });
          expect(snapshot.mock.calls).toEqual([
            ['Oil Slide', 'r1', 'SLICK', 'GLOBAL_TURN_END'],
            [rotation === 'INSTANT_ROTATOR_CW' ? 'Instant Rotate CW' : 'Instant Rotate CCW', 'r1', 'ROTATOR', 'GLOBAL_TURN_END'],
            ['Oil Slide', 'r1', 'SLICK', 'GLOBAL_TURN_END'],
          ]);
        }
        expect(robot.facing).toBe(rotation === 'INSTANT_ROTATOR_CW' ? Direction.SOUTH : Direction.NORTH);
      });
    }
  }

  for (const rotation of ['INSTANT_ROTATOR_CW', 'INSTANT_ROTATOR_CCW'] as const) {
    it(`applies ${rotation} once and terminates when no movement occurred`, () => {
      const robot = robotAt();
      const snapshot = vi.fn();
      resolveInstantHazards(robot, stateFor(robot, [{ type: rotation, pos: { x: 1, y: 1 } }]), snapshot);
      expect(robot.position).toEqual({ x: 1, y: 1 });
      expect(robot.facing).toBe(rotation === 'INSTANT_ROTATOR_CW' ? Direction.SOUTH : Direction.NORTH);
      expect(snapshot).toHaveBeenCalledTimes(1);
    });
  }
});
