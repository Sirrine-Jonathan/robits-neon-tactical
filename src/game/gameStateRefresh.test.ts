import { describe, it, expect, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ db: null as any, execute: vi.fn() }));
vi.mock('../../netlify/functions/utils/auth', () => ({verifyNeonToken: async () => ({userId:'user-1'})}));
vi.mock('../../netlify/functions/utils/db', () => ({getDbClient: () => mocks.db}));
vi.mock('../../netlify/functions/gameEngine', () => ({processTurnExecution: mocks.execute}));
import { handler } from '../../netlify/functions/get-game-state';
import * as schema from '../../db/schema';

function fixture(executed: boolean, nextTurnLocked = false) {
  let advanced = false;
  const before = {gameId:7,publicId:'AbC123xYz9Qq',name:'Synthetic match',status:'active',currentTurn:3,lastTurnAt:new Date().toISOString(),settings:JSON.stringify({gridSize:8,walls:[],coins:[],hazards:[]}),executionLog:null};
  const players = [{id:11,userId:'user-1',team:'PLAYER',robotState:JSON.stringify({name:'One',position:{x:1,y:1}})}];
  const moves = [{playerId:11,turnNumber:3,moves:JSON.stringify(['MOVE_FORWARD']),lockedAt:'2026-10-16T12:00:00Z'}];
  const calls: string[] = [];
  const moveTurns: number[] = [];
  function parameters(value: any): any[] { if (value?.queryChunks) return value.queryChunks.flatMap(parameters); if (value?.constructor?.name === "Param") return [value.value]; return []; }
  mocks.db = {execute: async () => ({rows: []}), select: () => ({from: (table:any) => {
    let predicate: any;
    const q:any = {where: (value: any) => {predicate=value;return q;},limit: () => q,orderBy: () => q,leftJoin: () => q,then: (resolve:any) => {
      if (table === schema.games) {calls.push('games');return Promise.resolve([advanced?{...before,currentTurn:4,executionLog:'[]'}:before]).then(resolve);}
      if (table === schema.gamePlayers) {calls.push('players'); return Promise.resolve(advanced?[{...players[0],robotState:JSON.stringify({name:'One',position:{x:2,y:1}})}]:players).then(resolve);}
      if (table === schema.gameMoves) {const turn=parameters(predicate)[1]; moveTurns.push(turn); calls.push(`moves:${turn}`); const next=[{...moves[0],turnNumber:4,moves:JSON.stringify(['TURN_LEFT']),lockedAt:'2026-10-16T12:01:00Z'}]; return Promise.resolve(turn===3?moves:nextTurnLocked?next:[]).then(resolve);}
      return Promise.resolve([]).then(resolve);
    }}; return q;
  }})};
  mocks.execute.mockImplementation(async () => {advanced=executed;return executed;});
  return {calls, moveTurns};
}
async function request(headers = {authorization:'Bearer synthetic'} as Record<string,string>) {const response:any=await handler({httpMethod:'GET',headers,path:'/get-game-state/7'} as any,{} as any,()=>{});expect(response.statusCode).toBe(200);return JSON.parse(response.body);}
describe('get-game-state turn refresh regression', () => {
 it('accepts a title-case Authorization header like other game handlers', async () => {fixture(false);const result=await request({Authorization:'Bearer synthetic'});expect(result.currentTurn).toBe(3);});
 it('keeps current lock and position when execution does not advance', async () => {const queries=fixture(false);const result=await request();expect(queries.moveTurns).toEqual([3]);expect(result.currentTurn).toBe(3);expect(result.gameState.playerRobot.position.x).toBe(1);expect(result.hasLockedMoves).toBe(true);});
 it('returns refreshed robot positions and next-turn locks after execution advances', async () => {const queries=fixture(true);const result=await request();console.log('REPRODUCTION',JSON.stringify({currentTurn:result.currentTurn,position:result.gameState.playerRobot.position,hasLockedMoves:result.hasLockedMoves,lockedMoves:result.lockedMoves,playerLockStatus:result.playerLockStatus,queries}));expect(queries.moveTurns).toEqual([3,4]);expect(result.currentTurn).toBe(4);expect.soft(result.gameState.playerRobot.position.x).toBe(2);expect.soft(result.hasLockedMoves).toBe(false);expect.soft(result.lockedMoves).toBeNull();expect.soft(result.playerLockStatus).toEqual([]);});
 it('returns server error if execution throws instead of advertising advancement', async () => {const queries=fixture(false);mocks.execute.mockRejectedValueOnce(new Error('synthetic execution failure'));const response:any=await handler({httpMethod:'GET',headers:{authorization:'Bearer synthetic'},path:'/get-game-state/7'} as any,{} as any,()=>{});expect(response.statusCode).toBe(500);expect(JSON.parse(response.body).error).toBe('synthetic execution failure');expect(queries.moveTurns).toEqual([3]);});
 it('preserves newly submitted next-turn locks instead of clearing them', async () => {const queries=fixture(true,true);const result=await request();expect(queries.moveTurns).toEqual([3,4]);expect(result.currentTurn).toBe(4);expect(result.gameState.playerRobot.position.x).toBe(2);expect(result.hasLockedMoves).toBe(true);expect(result.lockedMoves).toEqual(['TURN_LEFT']);expect(result.playerLockStatus).toEqual([{playerId:'11',lockedAt:'2026-10-16T12:01:00Z'}]);});
});
