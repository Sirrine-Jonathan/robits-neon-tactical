"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ROBOT_SYMBOLS = exports.ROBOT_SHAPES = exports.ROBOT_COLORS = exports.SALT_ROUNDS = exports.RESET_TOKEN_EXPIRY_HOURS = exports.JWT_EXPIRES_IN = exports.JWT_SECRET_KEY = exports.AUTH_TOKEN_STORAGE_KEY = exports.isSamePos = exports.DIRECTIONS = exports.MOVE_ANIMATION_DELAY = exports.COINS_TO_WIN = exports.BOT_MAX_COMMANDS = exports.PLAYER_MAX_COMMANDS = exports.GRID_SIZE = exports.API_BASE_URL = void 0;
// API Base URL for Netlify Functions
// When using Netlify Dev, API calls should target /.netlify/functions/
// This is handled by Netlify Dev proxying.
exports.API_BASE_URL = '/.netlify/functions';
// Game Constants
exports.GRID_SIZE = 12;
exports.PLAYER_MAX_COMMANDS = 7;
exports.BOT_MAX_COMMANDS = 7;
exports.COINS_TO_WIN = 10;
exports.MOVE_ANIMATION_DELAY = 800;
exports.DIRECTIONS = [
    { name: 'NORTH', dx: 0, dy: -1 },
    { name: 'EAST', dx: 1, dy: 0 },
    { name: 'SOUTH', dx: 0, dy: 1 },
    { name: 'WEST', dx: -1, dy: 0 },
];
const isSamePos = (p1, p2) => p1.x === p2.x && p1.y === p2.y;
exports.isSamePos = isSamePos;
// Authentication Constants
exports.AUTH_TOKEN_STORAGE_KEY = 'authToken';
exports.JWT_SECRET_KEY = process.env.JWT_SECRET || 'your-fallback-secret-for-dev';
exports.JWT_EXPIRES_IN = '1h';
exports.RESET_TOKEN_EXPIRY_HOURS = 1;
exports.SALT_ROUNDS = 10;
// Other constants can be added here as needed.
exports.ROBOT_COLORS = [
    { name: 'cyan', hex: '#06b6d4' },
    { name: 'fuchsia', hex: '#e879f9' },
    { name: 'orange', hex: '#fb923c' },
    { name: 'purple', hex: '#a855f7' },
    { name: 'emerald', hex: '#10b981' },
    { name: 'rose', hex: '#f43f5e' },
];
exports.ROBOT_SHAPES = ['default', 'circle', 'square', 'triangle', 'hexagon'];
exports.ROBOT_SYMBOLS = ['default', 'Σ', 'Ω', 'Δ', 'α', 'Ψ', 'Φ', 'Ξ'];
