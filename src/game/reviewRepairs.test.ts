// Synthetic handler acceptance tests: no network, credentials, or customer data.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import * as schema from '../../db/schema';
import { GRID_SIZE } from '../../constants';
const mocks = vi.hoisted(() => ({ db: null as any }));
vi.mock('../../netlify/functions/utils/auth', () => ({ verifyNeonToken: async () => ({ userId: 'synthetic-owner', name: 'Tester' }) }));
vi.mock('../../netlify/functions/utils/db', () => ({ getDbClient: () => mocks.db }));
vi.mock('../../netlify/functions/utils/appearance', () => ({ getSavedRobotAppearance: async () => ({ color: 'cyan', shape: 'default', symbol: 'default' }) }));
vi.mock('./boardGenerator', () => ({ generateBoardElements: () => ({ walls: [], coins: [], hazards: [] }), getArenaStartPositions: () => [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }], getFacingTowardCenter: () => 0 }));
vi.mock('../../netlify/functions/utils/nameGenerator', () => ({ generateGameName: () => 'Synthetic Match' }));
import { handler as create } from '../../netlify/functions/create-game';
import { handler as reset } from '../../netlify/functions/reset-singleplayer-game';
import { handler as getSolo } from '../../netlify/functions/get-singleplayer-game';

function fixture(options: { selectFailure?: boolean; batchFailure?: boolean } = {}) {
  const inserts: { table: any; value: any }[] = [];
  const operations: any[] = [];
  let individuallyExecuted = 0;
  const builder = (table: any, kind: string, value?: any) => ({ where: (condition: any) => {
    const operation = { table, kind, value, condition, then: (resolve: any) => { individuallyExecuted++; return Promise.resolve().then(resolve); } };
    operations.push(operation); return operation;
  } });
  const batch = vi.fn(async (items: any[]) => {
    expect(individuallyExecuted).toBe(0);
    expect(inserts).toHaveLength(0);
    expect(items).toEqual(operations);
    if (options.batchFailure) throw new Error('synthetic-db-password-and-query');
    return [];
  });
  mocks.db = {
    select: () => ({ from: () => { const q: any = { where: () => q, limit: () => q, then: (resolve: any, reject: any) => options.selectFailure ? Promise.reject(new Error('synthetic-db-password-and-query')).then(resolve, reject) : Promise.resolve([{ gameId: 77 }]).then(resolve, reject) }; return q; } }),
    insert: (table: any) => ({ values: (value: any) => { inserts.push({ table, value }); return { returning: async () => [{ gameId: 78 }], then: (resolve: any) => Promise.resolve().then(resolve) }; } }),
    update: (table: any) => ({ set: (value: any) => builder(table, 'update', value) }),
    delete: (table: any) => builder(table, 'delete'), batch,
  };
  return { inserts, operations, batch, individual: () => individuallyExecuted };
}
async function request(handler: any, queryStringParameters: any = {}, body = '{}') {
  return handler({ httpMethod: handler === getSolo ? 'GET' : 'POST', headers: { authorization: 'Bearer synthetic' }, queryStringParameters, body }, {}, () => {});
}
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());

describe('review repair handler acceptance', () => {
  it.each([
    [{}, '{}', { gridSize: GRID_SIZE, coinsToWin: 10, maxPlayers: 10 }],
    [{ gridSize: 'garbage', coinsToWin: 'NaN', maxPlayers: 'Infinity' }, '{}', { gridSize: GRID_SIZE, coinsToWin: 10, maxPlayers: 10 }],
    [{ gridSize: '-100', coinsToWin: '9999', maxPlayers: '-1' }, '{}', { gridSize: 4, coinsToWin: 50, maxPlayers: 2 }],
    [{ gridSize: '9999', coinsToWin: '-1', maxPlayers: '9999' }, '{}', { gridSize: 20, coinsToWin: 1, maxPlayers: 10 }],
    [{ gridSize: '5' }, '{"coinsToWin":17}', { gridSize: 6, coinsToWin: 17, maxPlayers: 10 }],
    [{ coinsToWin: '4' }, '{"coinsToWin":17}', { gridSize: GRID_SIZE, coinsToWin: 4, maxPlayers: 10 }],
    [{}, '{broken', { gridSize: GRID_SIZE, coinsToWin: 10, maxPlayers: 10 }],
  ])('persists bounded/default settings for %j', async (query, body, expected) => {
    const f = fixture(); const response = await request(create, query, body);
    expect(response.statusCode).toBe(201);
    const settings = JSON.parse(f.inserts.find(i => i.table === schema.games)!.value.settings);
    expect(settings).toMatchObject(expected);
    expect(f.inserts.filter(i => i.table === schema.gamePlayers)).toHaveLength(1);
  });
  it.each([reset, getSolo])('does not expose internal errors in solo failure response', async handler => {
    fixture({ selectFailure: true });
    const response = await request(handler);
    expect(response.statusCode).toBe(500);
    expect(JSON.parse(response.body)).toEqual({ message: 'Internal Server Error' });
    expect(response.body).not.toContain('synthetic-db-password-and-query');
    expect(response.headers['Content-Type']).toBe('application/json');
  });
  it('batches lazy cleanup and unlinks reports before deleting the old game', async () => {
    const f = fixture(); const response = await request(reset);
    expect(response.statusCode).toBe(200);
    expect(f.batch).toHaveBeenCalledTimes(1);
    expect(f.individual()).toBe(0);
    expect(f.operations.map(o => [o.kind, o.table])).toEqual([
      ['update', schema.defectReports], ['delete', schema.turnResults], ['delete', schema.gameMoves], ['delete', schema.gamePlayers], ['delete', schema.games],
    ]);
    expect(f.operations[0].value).toEqual({ gameId: null });
    for (const op of f.operations) {
      const query = new PgDialect().sqlToQuery(op.condition);
      expect(query.params).toEqual([77]);
      expect(query.sql).toContain('game_id');
    }
    expect(f.inserts.filter(i => i.table === schema.games)).toHaveLength(1);
    expect(f.inserts.filter(i => i.table === schema.gamePlayers)).toHaveLength(4);
  });
  it('stops before replacement creation if atomic cleanup fails', async () => {
    const f = fixture({ batchFailure: true }); const response = await request(reset);
    expect(response.statusCode).toBe(500);
    expect(f.batch).toHaveBeenCalledTimes(1);
    expect(f.individual()).toBe(0);
    expect(f.inserts).toEqual([]);
    expect(JSON.parse(response.body)).toEqual({ message: 'Internal Server Error' });
  });
});
