import {
  BattleState,
  CommandType,
  Direction,
  Team,
} from "../types";
import { BOT_PROFILES } from "./bots";
import { executeTurn } from "./rules";
import { fillCommandQueue } from "./utils";

/**
 * The tutorial game is fully deterministic: a small 6x6 board, one
 * bot, 3 coins to win, and fixed walls, hazards, and coin placement
 * every time. Following the tutorial steps, the player collects
 * 2 coins on turn 1 and the winning third coin on turn 2 (two
 * programs, both locked with empty slots that fill with Stay).
 * The bot runs a fixed script that also collects 2 coins and ends
 * turn 2 one coin short of winning.
 *
 * Board (x right, y down), player starts top-left facing east,
 * bot starts bottom-right facing west:
 *
 *   y=0:  P  >  c  .  c  .     c = coin, > = conveyor east
 *   y=1:  .  .  .  .  .  w     w = warp
 *   y=2:  .  .  s  .  .  .     s = slick
 *   y=3:  #  .  .  z  c  .     # = wall, z = lightning, c = winning coin
 *   y=4:  w  .  r  .  .  #     r = rotator
 *   y=5:  o  c  .  c  .  B     o = coin spawner, B = bot
 *
 * The inspect step highlights the conveyor at (1, 0): one MOVE
 * forward steps onto it and it carries the player east onto the
 * coin at (2, 0).
 *
 * Player turn 1 (after programming and removing a wrong RIGHT,
 * then playing Double Forward and trading in U-Turn):
 * Double Forward (conveyor to the coin at (2,0), then east),
 * MOVE (coin at (4,0)), RIGHT (face south), MOVE ends at (4,1)
 * with 2 coins. Three slots are left empty; locking fills them
 * with Stay.
 * Player turn 2: MOVE, MOVE collects the coin at (4,3) and wins,
 * again with empty slots left over.
 *
 * Bot turn 1: MOVE, MOVE (coin at (3,5)), MOVE, MOVE (coin at
 * (1,5)), RIGHT (west to north), MOVE, MOVE ends at (1,3) with
 * 2 coins.
 * Bot turn 2: MOVE, MOVE, RIGHT, MOVE, MOVE, RIGHT, MOVE ends at
 * (3,2) facing south, still on 2 coins: just short.
 */
export const TUTORIAL_GRID_SIZE = 6;
export const TUTORIAL_COINS_TO_WIN = 3;
export const TUTORIAL_BOT_ID = "bot-0";
/** The conveyor tile the inspect step highlights. */
export const TUTORIAL_INSPECT_TILE = { x: 1, y: 0 };

export const TUTORIAL_PLAYER_PROGRAMS: Record<number, CommandType[]> = {
  // Locked with three empty slots; fillCommandQueue pads with Stay.
  1: [
    CommandType.CARD_DOUBLE_FORWARD,
    CommandType.MOVE_FORWARD,
    CommandType.MOVE_FORWARD,
    CommandType.TURN_RIGHT,
    CommandType.MOVE_FORWARD,
  ],
  2: [CommandType.MOVE_FORWARD, CommandType.MOVE_FORWARD],
};

export const TUTORIAL_BOT_PROGRAMS: Record<number, CommandType[]> = {
  1: [
    CommandType.MOVE_FORWARD,
    CommandType.MOVE_FORWARD,
    CommandType.MOVE_FORWARD,
    CommandType.MOVE_FORWARD,
    CommandType.TURN_RIGHT,
    CommandType.MOVE_FORWARD,
    CommandType.MOVE_FORWARD,
  ],
  2: [
    CommandType.MOVE_FORWARD,
    CommandType.MOVE_FORWARD,
    CommandType.TURN_RIGHT,
    CommandType.MOVE_FORWARD,
    CommandType.MOVE_FORWARD,
    CommandType.TURN_RIGHT,
    CommandType.MOVE_FORWARD,
  ],
};

export function createTutorialBattle(playerName: string, playerId: string): BattleState {
  const bot = BOT_PROFILES[0];
  return {
    gridSize: TUTORIAL_GRID_SIZE,
    coinsToWin: TUTORIAL_COINS_TO_WIN,
    // A fixed private hand: the lesson plays Double Forward as
    // the first register and trades in U-Turn.
    cardHandSize: 3,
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
      { x: 0, y: 3 },
      { x: 5, y: 4 },
    ],
    coins: [
      { x: 2, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 3 },
      { x: 3, y: 5 },
      { x: 1, y: 5 },
    ],
    hazards: [
      { type: "CONVEYOR", pos: { x: 1, y: 0 }, dir: Direction.EAST },
      { type: "WARP", pos: { x: 5, y: 1 }, targetPos: { x: 0, y: 4 } },
      { type: "WARP", pos: { x: 0, y: 4 }, targetPos: { x: 5, y: 1 } },
      { type: "SLICK", pos: { x: 2, y: 2 } },
      { type: "SHOCK", pos: { x: 3, y: 3 } },
      { type: "INSTANT_ROTATOR_CW", pos: { x: 2, y: 4 } },
      // All coins come from spawners; every tutorial coin starts
      // spawned on its spawner, and none respawn during the two
      // scripted turns, so coin placement stays fixed. The extra
      // spawner at (0,5) starts empty, counting down.
      { type: "COIN_SPAWNER", pos: { x: 2, y: 0 }, interval: 99, nextSpawnTurn: 99 },
      { type: "COIN_SPAWNER", pos: { x: 4, y: 0 }, interval: 99, nextSpawnTurn: 99 },
      { type: "COIN_SPAWNER", pos: { x: 4, y: 3 }, interval: 99, nextSpawnTurn: 99 },
      { type: "COIN_SPAWNER", pos: { x: 3, y: 5 }, interval: 99, nextSpawnTurn: 99 },
      { type: "COIN_SPAWNER", pos: { x: 1, y: 5 }, interval: 99, nextSpawnTurn: 99 },
      { type: "COIN_SPAWNER", pos: { x: 0, y: 5 }, interval: 99, nextSpawnTurn: 99 },
    ],
    turnCount: 1,
    // The tutorial is deterministic: its lightning tile stays put
    // instead of rerolling before execution like a real game.
    lightningReroll: false,
    playerRobot: {
      id: playerId,
      team: Team.PLAYER,
      name: playerName,
      position: { x: 0, y: 0 },
      facing: Direction.EAST,
      coins: 0,
      currentHp: 100,
      maxHp: 100,
      color: "cyan",
      skipCommandFlag: false,
      cardHand: [
        { id: "tutorial-card-double-forward", type: CommandType.CARD_DOUBLE_FORWARD },
        { id: "tutorial-card-sidestep-left", type: CommandType.CARD_SIDESTEP_LEFT },
        { id: "tutorial-card-u-turn", type: CommandType.CARD_U_TURN },
      ],
      cardCount: 3,
    },
    enemies: [
      {
        id: TUTORIAL_BOT_ID,
        team: Team.ENEMY,
        name: bot.name,
        position: { x: 5, y: 5 },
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
        cardHand: [
          { id: "tutorial-bot-card-u-turn", type: CommandType.CARD_U_TURN },
          { id: "tutorial-bot-card-sidestep-right", type: CommandType.CARD_SIDESTEP_RIGHT },
          { id: "tutorial-bot-card-double-forward", type: CommandType.CARD_DOUBLE_FORWARD },
        ],
        cardCount: 3,
      },
    ],
  };
}

/**
 * Stateless tutorial entry: the battle for a step is derived from
 * the step alone, never from a saved game. Steps 0-12 are turn 1
 * programming/playback; steps 13-16 start from the deterministic result
 * of turn 1, so entering /arcade?tutorial=13 directly (or after
 * finishing, at any step) shows that step's board, not a stale
 * saved win.
 */
export function createTutorialBattleForStep(
  step: number,
  playerName: string,
  playerId: string
): BattleState {
  const battle = createTutorialBattle(playerName, playerId);
  if (step < 18) return battle;
  const program = (types: CommandType[]) =>
    fillCommandQueue(types.map((type, i) => ({
      id: `tutorial-${i}`,
      type,
      cardId: type === CommandType.CARD_DOUBLE_FORWARD ? "tutorial-card-double-forward" : undefined,
    })));
  const { finalState } = executeTurn(
    battle,
    {
      [playerId]: program(TUTORIAL_PLAYER_PROGRAMS[1]),
      [TUTORIAL_BOT_ID]: program(TUTORIAL_BOT_PROGRAMS[1]),
    },
    false,
    "INTERLEAVED"
  );
  return finalState;
}
