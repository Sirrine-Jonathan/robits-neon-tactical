export enum GameState {
  MENU = "MENU",
  BATTLE = "BATTLE",
  GAMEOVER = "GAMEOVER",
}

export enum Team {
  PLAYER = "PLAYER",
  ENEMY = "ENEMY",
}

export enum Direction {
  NORTH = 0,
  EAST = 1,
  SOUTH = 2,
  WEST = 3,
}

export enum CommandType {
  MOVE_FORWARD = "MOVE_FORWARD",
  TURN_LEFT = "TURN_LEFT",
  TURN_RIGHT = "TURN_RIGHT",
  STAY = "STAY",
}

export type TurnSequencingMode = "SEQUENTIAL" | "INTERLEAVED";

export interface Command {
  id: string;
  type: CommandType;
}

export interface Position {
  x: number;
  y: number;
}

export interface RobotIdentity {
  id: string; // Serial ID string for snapshot mapping
  dbId?: number; // The numeric serial ID from game_players table
  userId?: string; // Neon Auth User ID (UUID string)
  name: string;
  team: Team;
  role?: string; // e.g., 'PLAYER_1' (host), 'PLAYER_2', 'BOT'
  // Profile images for the robot background (pattern, else avatar,
  // else initials). URLs are short-lived presigned S3 GETs.
  avatarUrl?: string | null;
  patternUrl?: string | null;
  patternPreset?: string | null;
  robotShape?: string | null;
}

export interface RobotState extends RobotIdentity {
  position: Position;
  facing: Direction;
  maxHp: number;
  currentHp: number;
  coins: number;
  color: string;
  skipCommandFlag: boolean; // Indicates if the robot's next command should be skipped
}

export type HazardType =
  | "CONVEYOR"
  | "ROTATOR"
  | "ROTATOR_CW"
  | "ROTATOR_CCW"
  | "INSTANT_ROTATOR_CW"
  | "INSTANT_ROTATOR_CCW"
  | "WARP"
  | "PUSHER"
  | "SLICK"
  | "SCRAMBLER"
  | "MAGNET"
  | "COIN_SPAWNER"
  | "SHOCK";

export interface Hazard {
  type: HazardType;
  pos: Position;
  dir?: Direction; // For CONVEYOR, PUSHER
  targetPos?: Position; // For WARP
  interval?: number; // For COIN_SPAWNER
  clockwise?: boolean; // For ROTATOR
  nextSpawnTurn?: number; // For COIN_SPAWNER logic
  waitingForClear?: boolean; // For COIN_SPAWNER logic
  spawnOffset?: number; // For COIN_SPAWNER logic
}

export interface BattleState {
  gridSize: number;
  coinsToWin: number;
  turn: Team;
  phase: "PROGRAMMING" | "EXECUTION" | "ENVIRONMENT" | "WAITING";
  isThinking: boolean;
  playerRobot: RobotState;
  enemies: RobotState[];
  walls: Position[];
  coins: Position[];
  hazards: Hazard[];
  turnCount: number;
  turnSequencing?: TurnSequencingMode;
  isTest?: boolean;
}
