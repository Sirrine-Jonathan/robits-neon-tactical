import { Position } from '../types';
import { PLAYER_COLORS } from './constants';

export * from './constants';

// API Base URL for Netlify Functions
export const API_BASE_URL = '/.netlify/functions';

export const isSamePos = (p1: Position, p2: Position) => p1.x === p2.x && p1.y === p2.y;

export const getColorHex = (colorName: string) => {
  const color = PLAYER_COLORS.find((c) => c.name === colorName);
  return color ? color.hex : colorName;
};
