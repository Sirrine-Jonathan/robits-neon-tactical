/**
 * Single source of truth for game-creation defaults.
 *
 * Every creation path must read from here: the mission-configuration
 * dialog, lobby quick-create, the create-game Netlify function (when
 * params are omitted), arcade/singleplayer setup, and rematch.
 * Defaults used to be re-declared per path and drifted (dialog said
 * 4 operators while the server defaulted to 10). The pinning test in
 * defaults.test.ts fails if these values change without intent.
 */
export const GAME_DEFAULTS = {
  gridSize: 12,
  coinsToWin: 10,
  maxPlayers: 4,
  turnSequencing: "INTERLEAVED",
  /** Default specials; host may pick any count 0-5 of Shoot/Shield/Blast/Mine/Laser. */
  specialMoves: ["SHOOT", "SHIELD"],
  /** Hours a player has to lock in before auto-STAY resolves the turn. */
  turnDeadlineHours: 24,
  enabledHazards: [
    "CONVEYOR",
    "ROTATOR",
    "INSTANT_ROTATOR",
    "PUSHER",
    "SLICK",
    "SHOCK",
    "SCRAMBLER",
    "MAGNET",
    "WARP",
    "COIN_SPAWNER",
  ],
} as const;

/** Arcade is intentionally different: you plus this many bots. */
export const ARCADE_DEFAULTS = {
  botCount: 3,
  gridSize: GAME_DEFAULTS.gridSize,
  coinsToWin: GAME_DEFAULTS.coinsToWin,
} as const;

export type TurnSequencing = typeof GAME_DEFAULTS.turnSequencing | "INTERLEAVED";
