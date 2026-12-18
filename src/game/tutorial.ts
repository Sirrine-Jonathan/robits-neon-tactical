import {
  BattleState,
  CommandType,
  Direction,
  Team,
} from "../types";
import { BOT_PROFILES } from "./bots";

/**
 * The tutorial game is fully deterministic: a small 6x6 board, one
 * bot, 3 coins to win, and fixed walls, hazards, and coin placement
 * every time. Following the tutorial steps, the player collects
 * 2 coins on turn 1 and the winning third coin on turn 2 (two
 * programs). The bot runs a fixed script that also collects
 * 2 coins and ends turn 2 one coin short of winning.
 *
 * Board (x right, y down), player starts bottom-left facing east,
 * bot starts top-right facing west:
 *
 *   y=0:  .  .  c  .  c  B     c = coin, B = bot
 *   y=1:  m  w  .  C  .  .     m = magnet, w = warp, C = winning coin
 *   y=2:  #  .  .  .  .  s     # = wall, s = slick
 *   y=3:  >  #  .  .  z  .     > = conveyor east, z = shock
 *   y=4:  o  r  .  .  .  w     o = coin spawner, r = rotator
 *   y=5:  P  c  .  c  .  #     P = player
 *
 * Player turn 1: MOVE MOVE MOVE (coins at x=1 and x=3), LEFT,
 * MOVE MOVE ends at (3,3) with 2 coins, then SHIELD fills the last slot.
 * Player turn 2: MOVE, MOVE collects the coin at (3,1) and wins.
 *
 * Bot turn 1: MOVE (coin at x=4), MOVE, MOVE (coin at x=2), LEFT
 * (west to south), MOVE, MOVE ends at (2,2) with 2 coins.
 * Bot turn 2: MOVE, RIGHT, MOVE, RIGHT, MOVE, MOVE, RIGHT ends at
 * (1,1) facing east, still on 2 coins: just short.
 */
export const TUTORIAL_GRID_SIZE = 6;
export const TUTORIAL_COINS_TO_WIN = 3;
export const TUTORIAL_BOT_ID = "bot-0";

export const TUTORIAL_PLAYER_PROGRAMS: Record<number, CommandType[]> = {
  1: [
    CommandType.MOVE_FORWARD,
    CommandType.MOVE_FORWARD,
    CommandType.MOVE_FORWARD,
    CommandType.TURN_LEFT,
    CommandType.MOVE_FORWARD,
    CommandType.MOVE_FORWARD,
    // Last slot teaches specials; the shield changes nothing on
    // this route, so the win stays deterministic.
    CommandType.SHIELD,
  ],
  2: [CommandType.MOVE_FORWARD, CommandType.MOVE_FORWARD],
};

export const TUTORIAL_BOT_PROGRAMS: Record<number, CommandType[]> = {
  1: [
    CommandType.MOVE_FORWARD,
    CommandType.MOVE_FORWARD,
    CommandType.MOVE_FORWARD,
    CommandType.TURN_LEFT,
    CommandType.MOVE_FORWARD,
    CommandType.MOVE_FORWARD,
    // Last slot teaches specials; the shield changes nothing on
    // this route, so the win stays deterministic.
    CommandType.SHIELD,
  ],
  2: [
    CommandType.MOVE_FORWARD,
    CommandType.TURN_RIGHT,
    CommandType.MOVE_FORWARD,
    CommandType.TURN_RIGHT,
    CommandType.MOVE_FORWARD,
    CommandType.MOVE_FORWARD,
    CommandType.TURN_RIGHT,
  ],
};

export function createTutorialBattle(playerName: string, playerId: string): BattleState {
  const bot = BOT_PROFILES[0];
  return {
    gridSize: TUTORIAL_GRID_SIZE,
    coinsToWin: TUTORIAL_COINS_TO_WIN,
    turnSequencing: "INTERLEAVED",
    specialMoves: [
      CommandType.SHOOT,
      CommandType.SHIELD,
      CommandType.MINE,
      CommandType.LASER,
      CommandType.BLAST,
    ],
    turn: Team.PLAYER,
    phase: "PROGRAMMING",
    isThinking: false,
    walls: [
      { x: 0, y: 2 },
      { x: 1, y: 3 },
      { x: 5, y: 5 },
    ],
    coins: [
      { x: 1, y: 5 },
      { x: 3, y: 5 },
      { x: 3, y: 1 },
      { x: 4, y: 0 },
      { x: 2, y: 0 },
    ],
    hazards: [
      { type: "MAGNET", pos: { x: 0, y: 1 } },
      { type: "WARP", pos: { x: 1, y: 1 }, targetPos: { x: 5, y: 4 } },
      { type: "WARP", pos: { x: 5, y: 4 }, targetPos: { x: 1, y: 1 } },
      { type: "SLICK", pos: { x: 5, y: 2 } },
      { type: "CONVEYOR", pos: { x: 0, y: 3 }, dir: Direction.EAST },
      { type: "SHOCK", pos: { x: 4, y: 3 } },
      { type: "INSTANT_ROTATOR_CW", pos: { x: 1, y: 4 } },
      // Spawner is for show in the tutorial; it never fires during
      // the two scripted turns, so coin placement stays fixed.
      { type: "COIN_SPAWNER", pos: { x: 0, y: 4 }, interval: 99, nextSpawnTurn: 99 },
    ],
    turnCount: 1,
    playerRobot: {
      id: playerId,
      team: Team.PLAYER,
      name: playerName,
      position: { x: 0, y: 5 },
      facing: Direction.EAST,
      coins: 0,
      currentHp: 100,
      maxHp: 100,
      color: "cyan",
      skipCommandFlag: false,
    },
    enemies: [
      {
        id: TUTORIAL_BOT_ID,
        team: Team.ENEMY,
        name: bot.name,
        position: { x: 5, y: 0 },
        facing: Direction.WEST,
        coins: 0,
        currentHp: 100,
        maxHp: 100,
        color: bot.color,
        skipCommandFlag: false,
        robotShape: bot.robotShape,
        patternPreset: bot.patternPreset,
        patternBg: bot.patternBg,
        patternFg: bot.patternFg,
        patternScale: bot.patternScale,
        botPersonality: bot.personality,
      },
    ],
  };
}
