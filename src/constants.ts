// src/constants.ts

// API Base URL for Netlify Functions
// When using Netlify Dev, API calls should target /.netlify/functions/
// This is handled by Netlify Dev proxying.
export const API_BASE_URL = '/.netlify/functions';

// Game Constants
export const GRID_SIZE = 12;
export const PLAYER_MAX_COMMANDS = 7;
export const BOT_MAX_COMMANDS = 7;
export const COINS_TO_WIN = 50;

// Authentication Constants
export const AUTH_TOKEN_STORAGE_KEY = 'authToken';
export const JWT_SECRET_KEY = process.env.JWT_SECRET || 'your-fallback-secret-for-dev'; 
export const JWT_EXPIRES_IN = '1h';
export const RESET_TOKEN_EXPIRY_HOURS = 1;
export const SALT_ROUNDS = 10;

// Other constants can be added here as needed.