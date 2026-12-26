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
  MOVE_BACKWARD = "MOVE_BACKWARD",
  TURN_LEFT = "TURN_LEFT",
  TURN_RIGHT = "TURN_RIGHT",
  STAY = "STAY",
  SHOOT = "SHOOT",
  SHIELD = "SHIELD",
  BLAST = "BLAST",
  MINE = "MINE",
  LASER = "LASER",
  // Card commands: playable only from a card hand card (see
  // src/game/cards.ts). Each occupies one program slot, and at
  // any number of cards may be played per turn, plus one trash.
  CARD_DOUBLE_FORWARD = "CARD_DOUBLE_FORWARD",
  CARD_U_TURN = "CARD_U_TURN",
  CARD_SIDESTEP_LEFT = "CARD_SIDESTEP_LEFT",
  CARD_SIDESTEP_RIGHT = "CARD_SIDESTEP_RIGHT",
  CARD_BACKSTEP = "CARD_BACKSTEP",
  CARD_FORWARD_3 = "CARD_FORWARD_3",
  CARD_MAGNET_PULL = "CARD_MAGNET_PULL",
  CARD_WARP_ALPHA = "CARD_WARP_ALPHA",
  CARD_WARP_BETA = "CARD_WARP_BETA",
  CARD_WARP_GAMMA = "CARD_WARP_GAMMA",
  CARD_BACKWARD = "CARD_BACKWARD",
  CARD_SHOOT = "CARD_SHOOT",
  CARD_SHIELD = "CARD_SHIELD",
  CARD_BLAST = "CARD_BLAST",
  CARD_MINE = "CARD_MINE",
  CARD_LASER = "CARD_LASER",
}

/** The movement cards that can be dealt into a card hand. */
export type CardType =
  | CommandType.CARD_DOUBLE_FORWARD
  | CommandType.CARD_U_TURN
  | CommandType.CARD_SIDESTEP_LEFT
  | CommandType.CARD_SIDESTEP_RIGHT
  | CommandType.CARD_FORWARD_3
  | CommandType.CARD_MAGNET_PULL
  | CommandType.CARD_WARP_ALPHA
  | CommandType.CARD_WARP_BETA
  | CommandType.CARD_WARP_GAMMA
  | CommandType.CARD_BACKWARD
  | CommandType.CARD_SHOOT
  | CommandType.CARD_SHIELD
  | CommandType.CARD_BLAST
  | CommandType.CARD_MINE
  | CommandType.CARD_LASER;

/** One dealt card instance. `id` is unique within the hand/game. */
export interface HandCard {
  id: string;
  type: CardType;
}

/** Legacy special-move ids. Shoot, Shield, Blast, Mine, and Laser are cards now. Kept for stored games and already-locked legacy programs. */
export type SpecialMove =
  | CommandType.SHOOT
  | CommandType.SHIELD
  | CommandType.BLAST
  | CommandType.MINE
  | CommandType.LASER;

export type BotPersonality = "hunter" | "defender" | "balanced";

/** Visual/narration payload attached to a special-move snapshot. */
export interface SpecialEffect {
  kind: "SHOOT" | "SHIELD" | "BLAST" | "MINE" | "LASER" | "BULLET" | "MAGNET" | "LIGHTNING" | "CONVEYOR" | "COIN_PULL";
  robotId: string;
  from: Position;
  direction?: Direction;
  /** Tiles the effect covers (laser line / blast ring / bullet step). */
  /** For BULLET/SHOOT animation: tile the bullet travels to. */
  to?: Position;
  tiles: Position[];
  hitIds: string[];
  blockedIds: string[];
  /** Bullets pushed by another bullet, nearest first. */
  pushedIds?: string[];
  /** True when a bullet chain was stopped by a wall or edge. */
  pushBlocked?: boolean;
  /** Mine lifecycle shown by this snapshot, when kind is MINE. */
  mineAction?: "placed" | "exploded" | "blocked" | "failed";
  /** Conveyor phase riders gliding from belt tile to destination. */
  riders?: { robotId: string; from: Position; to: Position }[];
}

export type TurnSequencingMode = "SEQUENTIAL" | "INTERLEAVED";

export interface Command {
  id: string;
  type: CommandType;
  /** For card commands: the card hand card instance being played. */
  cardId?: string;
}

/**
 * One player's locked program for a turn. The trash choice rides
 * beside the commands (not as a command) so it never occupies a
 * slot and its card type is never revealed in playback/history.
 */
export interface ProgramSubmission {
  commands: Command[];
  cardTrashId?: string | null;
}

export interface Position {
  x: number;
  y: number;
}

export interface RobotIdentity {
  id: string; // Serial ID string for snapshot mapping
  dbId?: number; // The numeric serial ID from game_players table
  userId?: string; // Neon Auth User ID (UUID string)
  isBot?: boolean; // true for null-user bot players, always labeled BOT in UI
  name: string;
  team: Team;
  role?: string; // e.g., 'PLAYER_1' (host), 'PLAYER_2', 'BOT'
  // Profile images for the robot background (pattern, else avatar,
  // else initials). URLs are short-lived presigned S3 GETs.
  avatarUrl?: string | null;
  patternScale?: number | null;
  patternBg?: string | null;
  patternFg?: string | null;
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
  /** Shield up for the rest of this turn; blocks one hit, then drops. */
  shieldActive?: boolean;
  /** Blast hits taken this turn; become drainedSlots next turn. */
  pendingMoveDrain?: number;
  /** Programmable slots lost this turn (from last turn's blast). */
  drainedSlots?: number;
  botPersonality?: BotPersonality;
  /**
   * Private hand. Server responses include this only on the
   * requesting player's own robot; everyone else sees cardCount.
   */
  cardHand?: HandCard[];
  /** Public count of cards held (never their types). */
  cardCount?: number;
  /** Warp pair ids whose two endpoint cards are used up (never reshuffled). */
  spentWarpPairs?: string[];
}

export type HazardType =
  | "CONVEYOR"
  | "INSTANT_ROTATOR_CW"
  | "INSTANT_ROTATOR_CCW"
  | "WARP"
  | "SLICK"
  | "MAGNET"
  | "COIN_SPAWNER"
  | "SHOCK";

/** Hazard types removed from the game; stored boards may still carry them. */
export const REMOVED_HAZARD_TYPES = new Set<string>([
  "ROTATOR",
  "ROTATOR_CW",
  "ROTATOR_CCW",
  "PUSHER",
  "SCRAMBLER",
]);

export interface Hazard {
  type: HazardType;
  pos: Position;
  dir?: Direction; // For CONVEYOR
  targetPos?: Position; // For WARP
  interval?: number; // For COIN_SPAWNER
  nextSpawnTurn?: number; // For COIN_SPAWNER logic
  waitingForClear?: boolean; // For COIN_SPAWNER logic
  spawnOffset?: number; // For COIN_SPAWNER logic
  /** Card-placed warp endpoint: named pair, owner, active once both placed. */
  warpPairId?: string;
  warpOwnerId?: string;
  warpOwnerName?: string;
  warpActive?: boolean;
}

export interface Bullet {
  id: string;
  ownerId: string;
  pos: Position;
  direction: Direction;
}

export interface Mine {
  id: string;
  ownerId: string;
  pos: Position;
  /**
   * False while the placer is still standing on the mine. It arms
   * permanently the first time the placer leaves the tile; after
   * that it can trigger on anyone, including the placer.
   * Legacy mines without the flag are normalized by executeTurn.
   */
  armed?: boolean;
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
  /** The special moves enabled for this game (host picks 0-5). */
  specialMoves?: SpecialMove[];
  /**
   * Private hand size dealt to every player (0 = cards off,
   * 3 or 6 = on). Missing on legacy games, which stay cards-off.
   */
  cardHandSize?: number;
  /** Card types allowed in this game; missing means all (legacy). */
  enabledCards?: CardType[];
  /** Transient playback effect (bullet/blast/shield) for animation. */
  activeEffect?: SpecialEffect | null;
  /** Tiles involved in the move currently executing (playback). */
  activeTiles?: Position[];
  /** In-flight temporal bullets; persist across turns until hit/edge. */
  bullets?: Bullet[];
  /**
   * Placed mines; persist until triggered. Authoritative state
   * carries every mine, but any state handed to a viewer must be
   * filtered to that viewer's own mines (see mineVisibility.ts):
   * other robits' mines are invisible until they explode.
   */
  mines?: Mine[];
  isTest?: boolean;
  /**
   * Lightning (SHOCK) tiles reroll to open, unoccupied tiles just
   * before execution. Only deterministic fixtures (the tutorial)
   * opt out; undefined means reroll.
   */
  lightningReroll?: boolean;
}
