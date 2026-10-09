import { Command, CommandType, Position } from '../types';
import { PLAYER_COLORS, PLAYER_MAX_COMMANDS } from './constants';

export * from './constants';

// API Base URL for Netlify Functions
export const API_BASE_URL = '/.netlify/functions';

export const isSamePos = (p1: Position, p2: Position) => p1.x === p2.x && p1.y === p2.y;

export const fillCommandQueue = (commands: Command[], maxCommands = PLAYER_MAX_COMMANDS): Command[] => [
  ...commands,
  ...Array.from({ length: Math.max(0, maxCommands - commands.length) }, () => ({
    id: Math.random().toString(36),
    type: CommandType.STAY,
  })),
];

export const getColorHex = (colorName: string) => {
  const color = PLAYER_COLORS.find((c) => c.name === colorName);
  return color ? color.hex : colorName;
};
