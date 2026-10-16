import { beforeEach, describe, it, expect, vi } from 'vitest';
import { collectCoin, checkSpawnerVacated } from './utils';
import { RobotState, Team, Direction, Hazard } from '../types';

describe('Game Utils', () => {
  const mockSnapshot = vi.fn();
  beforeEach(() => mockSnapshot.mockClear());

  describe('collectCoin', () => {
    it('should collect a coin if robot is on the same tile', () => {
      const robot: RobotState = {
        id: 'r1',
        name: 'Robot 1',
        team: Team.PLAYER,
        position: { x: 1, y: 1 },
        facing: Direction.NORTH,
        maxHp: 10,
        currentHp: 10,
        coins: 0,
        color: 'blue',
        skipCommandFlag: false
      };
      const coins = [{ x: 1, y: 1 }, { x: 2, y: 2 }];
      const hazards: Hazard[] = [];

      const result = collectCoin(robot, coins, hazards, mockSnapshot);

      expect(result).toBe(true);
      expect(robot.coins).toBe(1);
      expect(coins).toHaveLength(1);
      expect(coins).not.toContainEqual({ x: 1, y: 1 });
      expect(mockSnapshot).toHaveBeenCalledWith('Collected Coin', 'r1', 'COIN', undefined);
    });

    it('should not collect a coin if robot is on a different tile', () => {
      const robot: RobotState = {
        id: 'r1',
        name: 'Robot 1',
        team: Team.PLAYER,
        position: { x: 0, y: 0 },
        facing: Direction.NORTH,
        maxHp: 10,
        currentHp: 10,
        coins: 0,
        color: 'blue',
        skipCommandFlag: false
      };
      const coins = [{ x: 1, y: 1 }];
      const hazards: Hazard[] = [];

      const result = collectCoin(robot, coins, hazards, mockSnapshot);

      expect(result).toBe(false);
      expect(robot.coins).toBe(0);
      expect(coins).toHaveLength(1);
      expect(mockSnapshot).not.toHaveBeenCalled();
    });

    it('should set spawner to waitingForClear if coin collected from a spawner tile', () => {
      const robot: RobotState = {
        id: 'r1',
        name: 'Robot 1',
        team: Team.PLAYER,
        position: { x: 1, y: 1 },
        facing: Direction.NORTH,
        maxHp: 10,
        currentHp: 10,
        coins: 0,
        color: 'blue',
        skipCommandFlag: false
      };
      const coins = [{ x: 1, y: 1 }];
      const spawner: Hazard = { type: 'COIN_SPAWNER', pos: { x: 1, y: 1 }, interval: 3 };
      const hazards = [spawner];

      collectCoin(robot, coins, hazards, mockSnapshot);

      expect(spawner.waitingForClear).toBe(true);
    });
  });

  describe('checkSpawnerVacated', () => {
    it('should reset waitingForClear and set nextSpawnTurn when robot leaves spawner', () => {
      const spawner: Hazard = {
        type: 'COIN_SPAWNER',
        pos: { x: 1, y: 1 },
        interval: 5,
        waitingForClear: true
      };
      const hazards = [spawner];
      const allRobots: RobotState[] = [
        {
          id: 'r1',
          name: 'Robot 1',
          team: Team.PLAYER,
          position: { x: 2, y: 2 }, // Different tile
          facing: Direction.NORTH,
          maxHp: 10,
          currentHp: 10,
          coins: 0,
          color: 'blue',
          skipCommandFlag: false
        }
      ];

      checkSpawnerVacated({ x: 1, y: 1 }, hazards, allRobots, 10);

      expect(spawner.waitingForClear).toBe(false);
      expect(spawner.nextSpawnTurn).toBe(15); // turnCount (10) + interval (5)
    });

    it('should NOT reset if robot is still on the spawner tile', () => {
      const spawner: Hazard = {
        type: 'COIN_SPAWNER',
        pos: { x: 1, y: 1 },
        interval: 5,
        waitingForClear: true
      };
      const hazards = [spawner];
      const allRobots: RobotState[] = [
        {
          id: 'r1',
          name: 'Robot 1',
          team: Team.PLAYER,
          position: { x: 1, y: 1 }, // Same tile
          facing: Direction.NORTH,
          maxHp: 10,
          currentHp: 10,
          coins: 0,
          color: 'blue',
          skipCommandFlag: false
        }
      ];

      checkSpawnerVacated({ x: 1, y: 1 }, hazards, allRobots, 10);

      expect(spawner.waitingForClear).toBe(true);
      expect(spawner.nextSpawnTurn).toBeUndefined();
    });
  });
});

// Exercise the shared helper through hazard resolution so snapshot phases survive
// the extraction at turn-end as well as direct collection calls.
import { resolveInstantHazards } from './rules';
it('preserves the caller phase when a slick collects a coin from a spawner', () => {
  const robot: RobotState = {
    id: 'phase-robot', name: 'Phase Robot', team: Team.PLAYER,
    position: { x: 1, y: 1 }, facing: Direction.EAST,
    maxHp: 10, currentHp: 10, coins: 0, color: 'blue', skipCommandFlag: false,
  };
  const spawner: Hazard = { type: 'COIN_SPAWNER', pos: { x: 2, y: 1 }, interval: 2 };
  const snapshot = vi.fn();
  const coins = [{ x: 2, y: 1 }];
  resolveInstantHazards(robot, {
    walls: [], hazards: [{ type: 'SLICK', pos: { x: 1, y: 1 } }, spawner],
    allRobots: [robot], coins, turnCount: 3, gridSize: 4,
  }, snapshot, Direction.EAST, 'GLOBAL_TURN_END');
  expect(robot.coins).toBe(1);
  expect(coins).toEqual([]);
  expect(spawner.waitingForClear).toBe(true);
  expect(snapshot).toHaveBeenCalledWith('Collected Coin', robot.id, 'COIN', 'GLOBAL_TURN_END');
});
