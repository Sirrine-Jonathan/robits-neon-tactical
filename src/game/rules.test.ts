import { describe, it, expect, vi } from 'vitest';
import { processRobotMove, applyEndOfTurnRules, resolveMagnets, executeTurn } from './rules';
import { RobotState, Team, Direction, Hazard, Position, CommandType, BattleState } from '../types';

const mockSnapshot = vi.fn();
import { beforeEach } from 'vitest';
beforeEach(() => mockSnapshot.mockClear());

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
        it('moving onto a conveyor does not ride it until the register phase', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [{ type: 'CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.SOUTH }];
            
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 0, y: 1 });
        });

        it('same-direction belts do not chain during a move', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [
                { type: 'CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.SOUTH },
                { type: 'CONVEYOR', pos: { x: 0, y: 2 }, dir: Direction.SOUTH }
            ];
            
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 0, y: 1 });
        });

        it('opposite-direction belts do not act during a move', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [
                { type: 'CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.SOUTH },
                { type: 'CONVEYOR', pos: { x: 0, y: 2 }, dir: Direction.NORTH }
            ];
            
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 0, y: 1 });
        });

        it('perpendicular belts do not act during a move', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [
                { type: 'CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.SOUTH },
                { type: 'CONVEYOR', pos: { x: 0, y: 2 }, dir: Direction.EAST }
            ];
            
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 0, y: 1 });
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

        it('should apply lightning shock skip command flag', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [{ type: 'SHOCK', pos: { x: 1, y: 1 } }];
            
            processRobotMove(robot, { x: 1, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            expect(robot.skipCommandFlag).toBe(true);
        });

        it('conveyor does not trigger destination hazards during a move', () => {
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
            
            expect(robot.position).toEqual({ x: 1, y: 0 });
            expect(robot.facing).toEqual(Direction.EAST);
        });

        it('should stop conveyor movement when hitting a wall', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const hazards: Hazard[] = [{ type: 'CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.SOUTH }];
            const walls: Position[] = [{ x: 0, y: 2 }];
            
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls, hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            // The conveyor cannot move the robot into the wall.
            expect(robot.position).toEqual({ x: 0, y: 1 });
        });

        it('should stop conveyor movement when hitting another robot', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            const robot2 = createBaseRobot({ x: 0, y: 2 });
            robot2.id = 'robot2';
            const hazards: Hazard[] = [{ type: 'CONVEYOR', pos: { x: 0, y: 1 }, dir: Direction.SOUTH }];
            
            processRobotMove(robot, { x: 0, y: 1 }, {
                walls: [], hazards, allRobots: [robot, robot2], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);

            // The conveyor cannot move the robot into the other robot.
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
        it('has no global turn-end hazards and clears leftover shock', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            robot.facing = Direction.NORTH;
            robot.skipCommandFlag = true;
            // Legacy saved-board hazards are inert here (executeTurn
            // also drops them from the board entirely).
            const hazards = [
                { type: 'ROTATOR', pos: { x: 1, y: 1 }, clockwise: true },
                { type: 'PUSHER', pos: { x: 1, y: 1 }, dir: Direction.EAST },
                { type: 'SCRAMBLER', pos: { x: 1, y: 1 } },
            ] as unknown as Hazard[];

            applyEndOfTurnRules([robot], {
                walls: [], hazards, turnCount: 1, coins: [], isTest: true
            }, mockSnapshot);

            expect(robot.position).toEqual({ x: 1, y: 1 });
            expect(robot.facing).toBe(Direction.NORTH);
            expect(robot.skipCommandFlag).toBe(false);
        });
    });

    describe('resolveMagnets once-per-turn tracking', () => {
        it('pulls each robot at most once when given the pulled set', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards: Hazard[] = [{ type: 'MAGNET', pos: { x: 1, y: 2 } }];
            const pulled = new Set<string>();
            const state = {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            };
            resolveMagnets(state, mockSnapshot, 'AFTER_ROBOT_COMMAND', pulled);
            expect(robot.position).toEqual({ x: 1, y: 2 });
            // Robot steps back adjacent; a second sweep must not pull.
            robot.position = { x: 1, y: 1 };
            resolveMagnets(state, mockSnapshot, 'AFTER_ROBOT_COMMAND', pulled);
            expect(robot.position).toEqual({ x: 1, y: 1 });
        });
    });

    describe('conveyor register phase', () => {
        it('rides one tile per register, turning belt does not rotate, can get off', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            robot.facing = Direction.NORTH;
            const enemy = createBaseRobot({ x: 5, y: 5 });
            enemy.id = 'enemy'; enemy.team = Team.ENEMY;
            const battle: BattleState = {
                gridSize: 6, coinsToWin: 10, turn: Team.PLAYER, phase: 'PROGRAMMING',
                isThinking: false, playerRobot: robot, enemies: [enemy], walls: [],
                coins: [], turnCount: 1, specialMoves: [], cardHandSize: 0,
                hazards: [
                    { type: 'CONVEYOR', pos: { x: 1, y: 1 }, dir: Direction.EAST },
                    { type: 'CONVEYOR', pos: { x: 2, y: 1 }, dir: Direction.SOUTH },
                ],
            };
            const cmd = (type: CommandType) => ({ id: type, type });
            const { finalState } = executeTurn(battle, {
                'test-robit': [cmd(CommandType.STAY), cmd(CommandType.STAY), cmd(CommandType.TURN_RIGHT), cmd(CommandType.MOVE_FORWARD)],
                enemy: [cmd(CommandType.STAY)],
            }, true);
            // Register 1: ride east to (2,1). Register 2: turning
            // belt rides south to (2,2), facing still north.
            // Register 3 turns east (the belt never rotated facing),
            // register 4 Forward gets off the belt to (3,2).
            expect(finalState.playerRobot.position).toEqual({ x: 3, y: 2 });
            expect(finalState.playerRobot.facing).toBe(Direction.EAST);
        });

        it('conveyor snapshots carry glide riders only on the first carried snapshot', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const enemy = createBaseRobot({ x: 4, y: 4 });
            enemy.id = 'enemy'; enemy.team = Team.ENEMY;
            const battle: BattleState = {
                gridSize: 8, coinsToWin: 10, turn: Team.PLAYER, phase: 'PROGRAMMING',
                isThinking: false, playerRobot: robot, enemies: [enemy], walls: [],
                coins: [], turnCount: 1, specialMoves: [], cardHandSize: 0,
                hazards: [
                    { type: 'CONVEYOR', pos: { x: 1, y: 1 }, dir: Direction.EAST },
                    { type: 'CONVEYOR', pos: { x: 4, y: 4 }, dir: Direction.SOUTH },
                    { type: 'CONVEYOR', pos: { x: 6, y: 6 }, dir: Direction.WEST },
                ],
            };
            const cmd = (type: CommandType) => ({ id: type, type });
            const { snapshots } = executeTurn(battle, {
                'test-robit': [cmd(CommandType.STAY)],
                enemy: [cmd(CommandType.STAY)],
            }, true);
            const conveyor = snapshots.filter((s: any) => s.effect?.kind === 'CONVEYOR');
            expect(conveyor.length).toBeGreaterThanOrEqual(2);
            // First carried snapshot glides every rider together.
            expect(conveyor[0].effect!.riders).toEqual(expect.arrayContaining([
                { robotId: 'test-robit', from: { x: 1, y: 1 }, to: { x: 2, y: 1 } },
                { robotId: 'enemy', from: { x: 4, y: 4 }, to: { x: 4, y: 5 } },
            ]));
            // Later narration keeps the phase (belts scroll) with no glide replay.
            for (const s of conveyor.slice(1)) expect(s.effect!.riders).toEqual([]);
            // Non-conveyor snapshots carry no conveyor effect: belts are static.
            for (const s of snapshots.filter((x: any) => x.commandType !== 'CONVEYOR')) {
                expect(s.effect?.kind).not.toBe('CONVEYOR');
            }
        });
    });

    describe('hazard edge cases', () => {
        it('conveyor cycle does not orbit during a move', () => {
            const robot = createBaseRobot({ x: 0, y: 1 });
            robot.facing = Direction.EAST;
            const hazards: Hazard[] = [
                { type: 'CONVEYOR', pos: { x: 1, y: 1 }, dir: Direction.EAST },
                { type: 'CONVEYOR', pos: { x: 2, y: 1 }, dir: Direction.SOUTH },
                { type: 'CONVEYOR', pos: { x: 2, y: 2 }, dir: Direction.WEST },
                { type: 'CONVEYOR', pos: { x: 1, y: 2 }, dir: Direction.NORTH },
            ];
            processRobotMove(robot, { x: 1, y: 1 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            // One trip around the loop, stopping before re-entering
            // the first belt instead of cycling until the loop cap.
            expect(robot.position).toEqual({ x: 1, y: 1 });
            const slides = mockSnapshot.mock.calls.filter((c) => c[0] === 'Conveyor Slide');
            expect(slides).toHaveLength(0);
        });

        it('co-located slick applies on move; conveyor waits for register phase', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            robot.facing = Direction.EAST;
            const hazards: Hazard[] = [
                { type: 'CONVEYOR', pos: { x: 1, y: 0 }, dir: Direction.EAST },
                { type: 'SLICK', pos: { x: 1, y: 0 } },
            ];
            processRobotMove(robot, { x: 1, y: 0 }, {
                walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            // Slick uses east move momentum and slides to (2,0);
            // the belt itself acts only after the register.
            expect(robot.position).toEqual({ x: 2, y: 0 });
        });

        it('shared adjacent tile: topmost magnet wins, occupied winner lets the next magnet pull', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards: Hazard[] = [
                { type: 'MAGNET', pos: { x: 1, y: 2 } },
                { type: 'MAGNET', pos: { x: 2, y: 1 } },
            ];
            const pulled = new Set<string>();
            resolveMagnets({ walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1 }, mockSnapshot, 'AFTER_ROBOT_COMMAND', pulled);
            // (2,1) is row 1, (1,2) is row 2: topmost wins regardless
            // of hazards-array order, and no second pull chains.
            expect(robot.position).toEqual({ x: 2, y: 1 });

            const robot2 = createBaseRobot({ x: 1, y: 1 });
            const blocker = createBaseRobot({ x: 2, y: 1 });
            blocker.id = 'blocker';
            resolveMagnets({ walls: [], hazards, allRobots: [robot2, blocker], coins: [], isTest: true, turnCount: 1 }, mockSnapshot, 'AFTER_ROBOT_COMMAND', new Set());
            expect(robot2.position).toEqual({ x: 1, y: 2 });
        });

        it('adjacent magnets never chain-pull the same robot in one turn', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards: Hazard[] = [
                { type: 'MAGNET', pos: { x: 2, y: 1 } },
                { type: 'MAGNET', pos: { x: 3, y: 1 } },
            ];
            const pulled = new Set<string>();
            const state = { walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1 };
            resolveMagnets(state, mockSnapshot, 'AFTER_ROBOT_COMMAND', pulled);
            expect(robot.position).toEqual({ x: 2, y: 1 });
            resolveMagnets(state, mockSnapshot, 'AFTER_ROBOT_COMMAND', pulled);
            expect(robot.position).toEqual({ x: 2, y: 1 });
        });


        it('narrates why a move, oil, and warp did nothing; conveyor waits', () => {
            const robot = createBaseRobot({ x: 0, y: 0 });
            robot.facing = Direction.EAST;
            processRobotMove(robot, { x: 1, y: 0 }, {
                walls: [{ x: 1, y: 0 }], hazards: [], allRobots: [robot], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            expect(mockSnapshot.mock.calls.map((c) => c[0])).toContain('Move blocked by wall');

            const belt = createBaseRobot({ x: 0, y: 0 });
            belt.facing = Direction.EAST;
            processRobotMove(belt, { x: 1, y: 0 }, {
                walls: [{ x: 2, y: 0 }],
                hazards: [{ type: 'CONVEYOR', pos: { x: 1, y: 0 }, dir: Direction.EAST }],
                allRobots: [belt], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            expect(belt.position).toEqual({ x: 1, y: 0 });
            expect(mockSnapshot.mock.calls.map((c) => c[0])).not.toContain('Conveyor blocked by wall');

            const headOn = createBaseRobot({ x: 0, y: 0 });
            headOn.facing = Direction.EAST;
            processRobotMove(headOn, { x: 1, y: 0 }, {
                walls: [],
                hazards: [
                    { type: 'CONVEYOR', pos: { x: 1, y: 0 }, dir: Direction.EAST },
                    { type: 'CONVEYOR', pos: { x: 2, y: 0 }, dir: Direction.WEST },
                ],
                allRobots: [headOn], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            expect(mockSnapshot.mock.calls.map((c) => c[0])).not.toContain('Conveyor held by head-on belt');

            const warp = createBaseRobot({ x: 0, y: 0 });
            warp.facing = Direction.EAST;
            const occupant = createBaseRobot({ x: 5, y: 5 });
            occupant.id = 'occupant';
            processRobotMove(warp, { x: 1, y: 0 }, {
                walls: [],
                hazards: [
                    { type: 'WARP', pos: { x: 1, y: 0 } },
                    { type: 'WARP', pos: { x: 5, y: 5 } },
                ],
                allRobots: [warp, occupant], coins: [], isTest: true, turnCount: 1
            }, mockSnapshot);
            expect(warp.position).toEqual({ x: 1, y: 0 });
            expect(mockSnapshot.mock.calls.map((c) => c[0])).toContain('Warp blocked: no available warp tile');
        });

        it('narrates a blocked magnet pull once per robot per turn', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const blocker = createBaseRobot({ x: 2, y: 1 });
            blocker.id = 'blocker';
            const hazards: Hazard[] = [{ type: 'MAGNET', pos: { x: 2, y: 1 } }];
            const notified = new Set<string>();
            const state = { walls: [], hazards, allRobots: [robot, blocker], coins: [], isTest: true, turnCount: 1 };
            resolveMagnets(state, mockSnapshot, 'AFTER_ROBOT_COMMAND', new Set(), notified);
            resolveMagnets(state, mockSnapshot, 'AFTER_ROBOT_COMMAND', new Set(), notified);
            const blocked = mockSnapshot.mock.calls.filter((c) => String(c[0]).startsWith('Magnet pull blocked:'));
            expect(String(blocked[0][0])).toContain('column 3, row 2');
            expect(String(blocked[0][0])).toContain('one pull this turn is not used up');
            expect(blocked).toHaveLength(1);
            expect(robot.position).toEqual({ x: 1, y: 1 });
        });

        it('sealed diagonal corner blocks a magnet pull without consuming it; one wall does not', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards: Hazard[] = [{ type: 'MAGNET', pos: { x: 2, y: 2 } }];
            const pulled = new Set<string>();
            resolveMagnets({
                walls: [{ x: 2, y: 1 }, { x: 1, y: 2 }], hazards,
                allRobots: [robot], coins: [], isTest: true, turnCount: 1,
            }, mockSnapshot, 'AFTER_ROBOT_COMMAND', pulled, new Set());
            expect(robot.position).toEqual({ x: 1, y: 1 });
            expect(pulled.has(robot.id)).toBe(false);
            expect(mockSnapshot.mock.calls.map((c) => c[0]).join(' ')).toContain('walls seal the diagonal corner');

            resolveMagnets({
                walls: [{ x: 2, y: 1 }], hazards,
                allRobots: [robot], coins: [], isTest: true, turnCount: 1,
            }, mockSnapshot, 'AFTER_ROBOT_COMMAND', pulled, new Set());
            expect(robot.position).toEqual({ x: 2, y: 2 });
            expect(pulled.has(robot.id)).toBe(true);
        });

        it('explains once when an already-pulled robot is beside another magnet', () => {
            const robot = createBaseRobot({ x: 2, y: 2 });
            const hazards: Hazard[] = [
                { type: 'MAGNET', pos: { x: 2, y: 2 } },
                { type: 'MAGNET', pos: { x: 3, y: 2 } },
            ];
            const immune = new Set<string>();
            const state = { walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1 };
            resolveMagnets(state, mockSnapshot, 'AFTER_ROBOT_COMMAND', new Set([robot.id]), new Set(), immune);
            resolveMagnets(state, mockSnapshot, 'AFTER_ROBOT_COMMAND', new Set([robot.id]), new Set(), immune);
            const notes = mockSnapshot.mock.calls.filter((c) => String(c[0]).includes('already pulled this turn'));
            expect(notes).toHaveLength(1);
            expect(robot.position).toEqual({ x: 2, y: 2 });
        });

        it('magnet pull onto co-located lightning shocks and skips the next command', () => {
            const robot = createBaseRobot({ x: 1, y: 1 });
            const hazards: Hazard[] = [
                { type: 'MAGNET', pos: { x: 2, y: 1 } },
                { type: 'SHOCK', pos: { x: 2, y: 1 } },
            ];
            resolveMagnets({ walls: [], hazards, allRobots: [robot], coins: [], isTest: true, turnCount: 1 }, mockSnapshot, 'AFTER_ROBOT_COMMAND', new Set());
            expect(robot.position).toEqual({ x: 2, y: 1 });
            expect(robot.skipCommandFlag).toBe(true);
            expect(mockSnapshot.mock.calls.map((c) => c[0]).join(' ')).toContain('pulled onto lightning');
        });

        it('multiple robots adjacent to one magnet: player order gets the tile', () => {
            const first = createBaseRobot({ x: 1, y: 1 });
            const second = createBaseRobot({ x: 3, y: 1 });
            second.id = 'second';
            const hazards: Hazard[] = [{ type: 'MAGNET', pos: { x: 2, y: 1 } }];
            resolveMagnets({ walls: [], hazards, allRobots: [first, second], coins: [], isTest: true, turnCount: 1 }, mockSnapshot, 'AFTER_ROBOT_COMMAND', new Set());
            expect(first.position).toEqual({ x: 2, y: 1 });
            expect(second.position).toEqual({ x: 3, y: 1 });
        });
    });
});
