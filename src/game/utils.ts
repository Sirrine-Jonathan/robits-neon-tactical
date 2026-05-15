import { Position } from '../types';

// API Base URL for Netlify Functions
export var API_BASE_URL = '/.netlify/functions';

// Game Constants
export var GRID_SIZE = 12;
export var PLAYER_MAX_COMMANDS = 7;
export var BOT_MAX_COMMANDS = 7;
export var COINS_TO_WIN = 10;
export var MOVE_ANIMATION_DELAY = 800;

export var DIRECTIONS = [
  { name: 'NORTH', dx: 0, dy: -1 },
  { name: 'EAST', dx: 1, dy: 0 },
  { name: 'SOUTH', dx: 0, dy: 1 },
  { name: 'WEST', dx: -1, dy: 0 },
];

export var isSamePos = (p1: Position, p2: Position) => p1.x === p2.x && p1.y === p2.y;

// Authentication Constants
export var AUTH_TOKEN_STORAGE_KEY = 'authToken';
export var JWT_SECRET_KEY = 'your-fallback-secret-for-dev'; 
export var JWT_EXPIRES_IN = '1h';
export var RESET_TOKEN_EXPIRY_HOURS = 1;
export var SALT_ROUNDS = 10;

export var MAX_PLAYERS = 10;

export var PLAYER_COLORS = [
  { name: "cyan", hex: "#06b6d4" },
  { name: "fuchsia", hex: "#e879f9" },
  { name: "orange", hex: "#fb923c" },
  { name: "purple", hex: "#a855f7" },
  { name: "lime", hex: "#84cc16" },
  { name: "yellow", hex: "#fde047" },
  { name: "rose", hex: "#f43f5e" },
  { name: "sky", hex: "#0ea5e9" },
  { name: "amber", hex: "#f59e0b" },
  { name: "emerald", hex: "#10b881" },
];

export var BOT_CONFIGS = [
    { name: "SIGMA", pos: { x: GRID_SIZE - 1, y: 0 }, color: "fuchsia" },
    { name: "OMEGA", pos: { x: 0, y: GRID_SIZE - 1 }, color: "orange" },
    { name: "DELTA", pos: { x: GRID_SIZE - 1, y: GRID_SIZE - 1 }, color: "purple" },
    { name: "ALPHA", pos: { x: Math.floor(GRID_SIZE / 2) - 1, y: 0 }, color: "lime" },
    { name: "BETA", pos: { x: Math.floor(GRID_SIZE / 2), y: GRID_SIZE - 1 }, color: "yellow" },
    { name: "GAMMA", pos: { x: 0, y: Math.floor(GRID_SIZE / 2) - 1 }, color: "rose" },
    { name: "ZETA", pos: { x: GRID_SIZE - 1, y: Math.floor(GRID_SIZE / 2) }, color: "sky" },
    { name: "ETA", pos: { x: 2, y: 0 }, color: "amber" },
    { name: "THETA", pos: { x: GRID_SIZE - 3, y: GRID_SIZE - 1 }, color: "emerald" }
];

export var getColorHex = (colorName: string) => {
  const color = PLAYER_COLORS.find((c) => c.name === colorName);
  return color ? color.hex : colorName;
};

