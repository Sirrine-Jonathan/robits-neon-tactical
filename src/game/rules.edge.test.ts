import { describe, it, expect, vi } from 'vitest';
import { 
  processRobotMove, 
  applyEndOfTurnRules, 
  resolveMagnets, 
  resolveInstantHazards, 
  updateSpawners, 
  executeTurn 
} from './rules';
import { RobotState, Team, Direction, Hazard, CommandType } from '../types';

const mockSnapshot = vi.fn();

const createRobot = (id: string, x: number, y: number, facing: Direction): RobotState => ({
  id,
  name: id,
  team: Team.PLAYER,
  position: { x, y },
  facing,
  coins: 0,
  currentHp: 100,
  maxHp: 100,
  color: 'cyan',
  skipCommandFlag: false,
});

describe('rules.ts - Comprehensive Logic Tests', () => {

  it('updateSpawners - initializes and spawns when clear', () => {
    const hazards: Hazard[] = [
      { type: 'COIN_SPAWNER', pos: { x: 1, y: 1 }, interval: 2, spawnOffset: 1 }
    ];
    const coins: any[] = [];
    const robots: RobotState[] = [];
    
    // Turn 1 (next is 2)
    updateSpawners({ hazards, robots, coins, turnCount: 1 }, mockSnapshot);
    expect(hazards[0].nextSpawnTurn).toBe(3); // 2 + 1
    
    // Turn 2
    updateSpawners({ hazards, robots, coins, turnCount: 2 }, mockSnapshot);
    expect(coins.length).toBe(1);
    expect(coins[0]).toEqual({ x: 1, y: 1 });
    expect(hazards[0].nextSpawnTurn).toBe(5); // 3 + 2
  });

  it('updateSpawners - robot on spawner blocks spawn and collects immediately', () => {
    const hazards: Hazard[] = [
      { type: 'COIN_SPAWNER', pos: { x: 1, y: 1 }, interval: 2, nextSpawnTurn: 2 }
    ];
    const coins: any[] = [];
    const robot = createRobot('p1', 1, 1, Direction.NORTH);
    const robots = [robot];
    
    // Turn 1 (next is 2) - should try to spawn, but robot is there
    updateSpawners({ hazards, robots, coins, turnCount: 1 }, mockSnapshot);
    expect(coins.length).toBe(0); // No coin on board
    expect(robot.coins).toBe(1); // Collected immediately
    expect(hazards[0].waitingForClear).toBe(true);
  });

  it('updateSpawners - waitingForClear resolves when robot leaves', () => {
    const hazards: Hazard[] = [
      { type: 'COIN_SPAWNER', pos: { x: 1, y: 1 }, interval: 2, waitingForClear: true }
    ];
    const coins: any[] = [];
    const robots: RobotState[] = [createRobot('p1', 2, 2, Direction.NORTH)]; // Not on spawner
    
    updateSpawners({ hazards, robots, coins, turnCount: 1 }, mockSnapshot);
    expect(hazards[0].waitingForClear).toBe(false);
    expect(hazards[0].nextSpawnTurn).toBe(4); // 2 + 2
  });

  it('processRobotMove - blocked by bounds', () => {
    const robot = createRobot('p1', 0, 0, Direction.NORTH);
    const result = processRobotMove(robot, { x: -1, y: 0 }, {
      walls: [], hazards: [], allRobots: [robot], coins: [], turnCount: 1
    }, mockSnapshot);
    expect(result.success).toBe(false);
    expect(robot.position).toEqual({ x: 0, y: 0 });
  });

  it('processRobotMove - collects coin during move and sets spawner to waiting', () => {
    const robot = createRobot('p1', 0, 0, Direction.NORTH);
    const hazards: Hazard[] = [{ type: 'COIN_SPAWNER', pos: { x: 0, y: 1 } }];
    const coins = [{ x: 0, y: 1 }];
    
    processRobotMove(robot, { x: 0, y: 1 }, {
      walls: [], hazards, allRobots: [robot], coins, turnCount: 1
    }, mockSnapshot);
    
    expect(robot.coins).toBe(1);
    expect(coins.length).toBe(0);
    expect(hazards[0].waitingForClear).toBe(true);
  });

  it('resolveInstantHazards - breaks loop to prevent infinite recursion', () => {
    const robot = createRobot('p1', 1, 1, Direction.NORTH);
    // Two warps pointing to each other
    const hazards: Hazard[] = [
      { type: 'WARP', pos: { x: 1, y: 1 }, targetPos: { x: 2, y: 2 } },
      { type: 'WARP', pos: { x: 2, y: 2 }, targetPos: { x: 1, y: 1 } }
    ];
    
    resolveInstantHazards(robot, {
      walls: [], hazards, allRobots: [robot], coins: [], turnCount: 1, isTest: true
    }, mockSnapshot);
    
    // Should warp once and stop
    expect(robot.position).toEqual({ x: 2, y: 2 });
  });

  it('resolveInstantHazards - INSTANT_ROTATOR CCW', () => {
    const robot = createRobot('p1', 1, 1, Direction.NORTH);
    const hazards: Hazard[] = [{ type: 'INSTANT_ROTATOR_CCW', pos: { x: 1, y: 1 } }];
    
    resolveInstantHazards(robot, {
      walls: [], hazards, allRobots: [robot], coins: [], turnCount: 1, isTest: true
    }, mockSnapshot);
    
    expect(robot.facing).toBe(Direction.WEST);
  });

  it('applyEndOfTurnRules - PUSHER into another hazard', () => {
    const robot = createRobot('p1', 1, 1, Direction.NORTH);
    const hazards: Hazard[] = [
      { type: 'PUSHER', pos: { x: 1, y: 1 }, dir: Direction.EAST },
      { type: 'ROTATOR_CW', pos: { x: 2, y: 1 } }
    ];
    
    applyEndOfTurnRules([robot], {
      walls: [], hazards, turnCount: 1, coins: []
    }, mockSnapshot);
    
    expect(robot.position).toEqual({ x: 2, y: 1 });
    // Note: applyEndOfTurnRules resolves instant hazards for the new pos, but ROTATOR is not instant
    // so it won't trigger the ROTATOR on the new pos in the same phase.
  });

  it('applyEndOfTurnRules - SCRAMBLER', () => {
    const robot = createRobot('p1', 1, 1, Direction.NORTH);
    const hazards: Hazard[] = [{ type: 'SCRAMBLER', pos: { x: 1, y: 1 } }];
    
    applyEndOfTurnRules([robot], {
      walls: [], hazards, turnCount: 1, coins: [], isTest: true
    }, mockSnapshot);
    
    expect(robot.facing).toBe(Direction.EAST); // isTest increments by 1
  });

  it('resolveMagnets - collects coin when pulled', () => {
    const robot = createRobot('p1', 0, 0, Direction.NORTH);
    const hazards: Hazard[] = [{ type: 'MAGNET', pos: { x: 1, y: 1 } }];
    const coins = [{ x: 1, y: 1 }];
    
    resolveMagnets({
      walls: [], hazards, allRobots: [robot], coins, turnCount: 1
    }, mockSnapshot);
    
    expect(robot.position).toEqual({ x: 1, y: 1 });
    expect(robot.coins).toBe(1);
  });

  it('executeTurn - skip command flag works', () => {
    const robot = createRobot('p1', 1, 1, Direction.NORTH);
    robot.skipCommandFlag = true;
    
    const battle: any = {
      playerRobot: robot,
      enemies: [],
      coins: [],
      hazards: [],
      walls: [],
      turnCount: 1,
    };
    
    const moves = { p1: [{ id: 'c1', type: CommandType.MOVE_FORWARD }] };
    
    const { finalState } = executeTurn(battle, moves, true);
    
    expect(finalState.playerRobot.position).toEqual({ x: 1, y: 1 });
    expect(finalState.playerRobot.skipCommandFlag).toBe(false);
  });

  it('executeTurn - stays', () => {
    const robot = createRobot('p1', 1, 1, Direction.NORTH);
    const battle: any = {
      playerRobot: robot,
      enemies: [],
      coins: [],
      hazards: [],
      walls: [],
      turnCount: 1,
    };
    const moves = { p1: [{ id: 'c1', type: CommandType.STAY }] };
    
    const { finalState } = executeTurn(battle, moves, true);
    expect(finalState.playerRobot.position).toEqual({ x: 1, y: 1 });
  });

});
