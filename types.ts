export enum GameState {
  MENU = 'MENU',
  BATTLE = 'BATTLE',
  GAMEOVER = 'GAMEOVER'
}

export enum Team {
  PLAYER = 'PLAYER',
  ENEMY = 'ENEMY'
}

export enum Direction {
  NORTH = 0,
  EAST = 1,
  SOUTH = 2,
  WEST = 3
}

export enum CommandType {
  MOVE_FORWARD = 'MOVE_FORWARD',
  TURN_LEFT = 'TURN_LEFT',
  TURN_RIGHT = 'TURN_RIGHT',
  STAY = 'STAY'
}

export interface Command {
  id: string;
  type: CommandType;
}

export interface Position {
  x: number;
  y: number;
}

export interface RobotState {
  id: string;
  team: Team;
  name: string;
  position: Position;
  facing: Direction;
  maxHp: number;
  currentHp: number;
  coins: number;
  color: string;
  userId?: number; // Optional: Link to user in multiplayer
}

export type HazardType = 'CONVEYOR' | 'ROTATOR' | 'WARP' | 'PUSHER' | 'SLICK' | 'SHOCK' | 'SCRAMBLER' | 'MAGNET' | 'COIN_SPAWNER' | 'EXPRESS_CONVEYOR';

export interface Hazard {
  type: HazardType;
  pos: Position;
  dir?: Direction;
  clockwise?: boolean;
  targetPos?: Position;
  interval?: number; // For COIN_SPAWNER
}

export interface BattleState {
  gridSize: number;
  turn: Team;
  phase: 'PROGRAMMING' | 'EXECUTION' | 'ENVIRONMENT';
  isThinking: boolean;
  playerRobot: RobotState;
  enemies: RobotState[];
  walls: Position[];
  coins: Position[];
  hazards: Hazard[];
  turnCount: number;
}