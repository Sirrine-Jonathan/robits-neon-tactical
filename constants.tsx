import { Position } from './types';

export const GRID_SIZE = 12;
export const PLAYER_MAX_COMMANDS = 7;
export const BOT_MAX_COMMANDS = 5;
export const COINS_TO_WIN = 10;

export const DIRECTIONS = [
  { name: 'NORTH', dx: 0, dy: -1 },
  { name: 'EAST', dx: 1, dy: 0 },
  { name: 'SOUTH', dx: 0, dy: 1 },
  { name: 'WEST', dx: -1, dy: 0 },
];

export const isSamePos = (p1: Position, p2: Position) => p1.x === p2.x && p1.y === p2.y;