import { Position, RobotState } from './types';

export enum GameEventType {
  MOVE = 'MOVE',
  TURN = 'TURN',
  HAZARD = 'HAZARD',
  COIN_COLLECT = 'COIN_COLLECT',
  SPAWN = 'SPAWN',
  SKIP = 'SKIP',
  BATTLE_START = 'BATTLE_START',
  BATTLE_END = 'BATTLE_END',
  PHASE_CHANGE = 'PHASE_PHANGE'
}

export interface GameEvent {
  type: GameEventType;
  payload: {
    robotId?: string;
    position?: Position;
    prevPosition?: Position;
    hazardType?: string;
    reason?: string;
    commandIndex?: number;
    commandType?: string;
    coins?: number;
    winner?: string;
    turnCount?: number;
    [key: string]: any;
  };
  timestamp: number;
}

type GameEventCallback = (event: GameEvent) => void;

class GameEventBus {
  private listeners: Set<GameEventCallback> = new Set();

  subscribe(callback: GameEventCallback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  emit(type: GameEventType, payload: any) {
    const event: GameEvent = {
      type,
      payload,
      timestamp: Date.now()
    };
    this.listeners.forEach(listener => listener(event));
  }
}

export const gameEventBus = new GameEventBus();
