import { Position } from './types';
export * from './src/game/utils';

// API Base URL for Netlify Functions
// When using Netlify Dev, API calls should target /.netlify/functions/
// This is handled by Netlify Dev proxying.
export const API_BASE_URL = '/.netlify/functions';

// Authentication Constants
export const AUTH_TOKEN_STORAGE_KEY = 'authToken';
export const JWT_SECRET_KEY = 'your-fallback-secret-for-dev'; 
export const JWT_EXPIRES_IN = '1h';
export const RESET_TOKEN_EXPIRY_HOURS = 1;
export const SALT_ROUNDS = 10;

export const MAX_PLAYERS = 10;
