/**
 * Single source of truth for game-creation defaults.
 *
 * Every creation path must read from here: the mission-configuration
 * dialog, lobby quick-create, the create-game Netlify function (when
 * params are omitted), arcade/singleplayer setup, and play again.
 * Defaults used to be re-declared per path and drifted (dialog said
 * 4 operators while the server defaulted to 10). The pinning test in
 * defaults.test.ts fails if these values change without intent.
 */
export const MAX_COINS_TO_WIN = 18;

export const GAME_DEFAULTS = {
  gridSize: 12,
  coinsToWin: 10,
  maxPlayers: 4,
  turnSequencing: "INTERLEAVED",
  /** Laser is a constant move; Backward/Shoot/Shield/Blast/Mine are cards. Legacy field kept for stored-game compatibility. */
  specialMoves: ["LASER"],
  /** Private card hand size; host may set 0 (off), 3, or 6. */
  cardHandSize: 3,
  /** Card types that may be dealt; host may disable specific cards. */
  enabledCards: [
    "CARD_DOUBLE_FORWARD",
    "CARD_U_TURN",
    "CARD_SIDESTEP_LEFT",
    "CARD_SIDESTEP_RIGHT",
    "CARD_FORWARD_3",
    "CARD_MAGNET_PULL",
    "CARD_WARP_ALPHA",
    "CARD_WARP_BETA",
    "CARD_WARP_GAMMA",
    "CARD_BACKWARD",
    "CARD_SHOOT",
    "CARD_SHIELD",
    "CARD_BLAST",
    "CARD_MINE",
  ],
  /** Hours a player has to lock in before auto-STAY resolves the turn. */
  turnDeadlineHours: 24,
  enabledHazards: [
    "CONVEYOR",
    "INSTANT_ROTATOR",
    "SLICK",
    "SHOCK",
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
  cardHandSize: GAME_DEFAULTS.cardHandSize,
  enabledCards: GAME_DEFAULTS.enabledCards,
} as const;

export type TurnSequencing = typeof GAME_DEFAULTS.turnSequencing | "INTERLEAVED";
