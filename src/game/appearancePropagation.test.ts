// Real endpoint handlers with synthetic persistence; never connects to a database.
import { describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ db: null as any }));
vi.mock('../../netlify/functions/utils/auth', () => ({ verifyNeonToken: async () => ({ userId: 'synthetic-user', name: 'Synthetic Player' }) }));
vi.mock('../../netlify/functions/utils/db', () => ({ getDbClient: () => mocks.db }));
vi.mock('../../netlify/functions/utils/nameGenerator', () => ({ generateGameName: () => 'Synthetic Arena' }));
vi.mock('./boardGenerator', () => ({
  generateBoardElements: () => ({ walls: [], coins: [], hazards: [] }),
  getArenaStartPositions: () => Array.from({ length: 10 }, (_, x) => ({ x, y: 0 })),
  getBotStartPositions: () => Array.from({ length: 10 }, (_, x) => ({ x, y: 7 })),
  getFacingTowardCenter: () => 'SOUTH',
}));
import { handler as createGame } from '../../netlify/functions/create-game';
import { handler as joinGame } from '../../netlify/functions/join-game';
import { handler as arcadeGame } from '../../netlify/functions/get-singleplayer-game';
import { handler as resetArcade } from '../../netlify/functions/reset-singleplayer-game';
import * as schema from '../../db/schema';

const appearance = { color: 'purple', shape: 'tank', symbol: '⚡' };
function fixture(mode: 'create' | 'join' | 'arcade-new' | 'arcade-existing' | 'reset', profile: any = { robotColor: appearance.color, robotShape: appearance.shape, robotSymbol: appearance.symbol }) {
  const profileUserIds: any[] = [];
  function parameters(value: any): any[] { if (value?.queryChunks) return value.queryChunks.flatMap(parameters); if (value?.constructor?.name === 'Param') return [value.value]; return []; }
  const inserted: { table: any; value: any }[] = [];
  const oldState = JSON.stringify({ color: 'cyan', shape: 'capsule', symbol: '◆', position: { x: 3, y: 4 } });
  const existingPlayer = { id: 11, userId: 'synthetic-user', team: 'PLAYER_1', robotState: oldState };
  const game = { gameId: 7, status: 'waiting', currentTurn: 2, settings: JSON.stringify({ gridSize: 8, maxPlayers: 10 }) };
  mocks.db = {
    select: () => ({ from: (table: any) => {
      const query: any = { where: (predicate: any) => { if (table === schema.users) profileUserIds.push(...parameters(predicate)); return query; }, limit: () => query, then: (resolve: any) => {
        const rows = table === schema.users ? (profile ? [{ userId: 'synthetic-user', ...profile }] : [])
          : table === schema.games ? (mode === 'join' || mode === 'arcade-existing' || mode === 'reset' ? [game] : [])
          : table === schema.gamePlayers ? (mode === 'join' ? [{ id: 9, userId: 'someone-else', team: 'PLAYER_1', robotState: '{}' }] : [existingPlayer]) : [];
        return Promise.resolve(rows).then(resolve);
      } }; return query;
    } }),
    insert: (table: any) => ({ values: (value: any) => {
      inserted.push({ table, value });
      return { returning: async () => [{ ...game, ...value }], then: (resolve: any) => Promise.resolve([]).then(resolve) };
    } }),
    delete: () => ({ where: async () => [] }),
    batch: async (queries: any[]) => Promise.all(queries),
    update: vi.fn((table: any) => {
      if (table !== schema.defectReports) throw new Error('Existing robot snapshots must not be rewritten');
      return { set: () => ({ where: async () => [] }) };
    }),
  };
  return { inserted, existingPlayer, oldState, profileUserIds };
}
async function call(handler: any, method: string) {
  return handler({ httpMethod: method, headers: { authorization: 'Bearer synthetic' }, body: JSON.stringify({ gameId: 7, userId: 'attacker-user', robotColor: 'red', robotShape: 'shield', robotSymbol: '✖' }), queryStringParameters: { botCount: '1', userId: 'attacker-user', robotColor: 'red' } }, {}, () => {});
}
function humanState(inserted: {table: any; value: any}[]) {
  const row = inserted.find(entry => entry.table === schema.gamePlayers && entry.value.userId === 'synthetic-user');
  expect(row, 'handler must persist a human robot').toBeDefined();
  return JSON.parse(row!.value.robotState);
}
describe('saved appearance propagation into new robot snapshots', () => {
  it.each([
    ['multiplayer creator', 'create', createGame, 'POST', 201],
    ['joining player', 'join', joinGame, 'POST', 200],
    ['new arcade player', 'arcade-new', arcadeGame, 'GET', 200],
    ['reset arcade player', 'reset', resetArcade, 'POST', 200],
  ] as const)('%s receives saved color, shape and symbol', async (_, mode, handler, method, status) => {
    const { inserted, profileUserIds } = fixture(mode);
    const response = await call(handler, method);
    expect(response.statusCode).toBe(status);
    expect(humanState(inserted)).toMatchObject(appearance);
    expect(profileUserIds).toEqual(['synthetic-user']);
  });
  it.each([['missing', null], ['invalid', { robotColor: 'bad', robotShape: 'bad', robotSymbol: 'bad' }]])('uses safe defaults for %s saved preferences in every new human entry path', async (_, profile) => {
    for (const [mode, handler, method] of [['create', createGame, 'POST'], ['join', joinGame, 'POST'], ['arcade-new', arcadeGame, 'GET'], ['reset', resetArcade, 'POST']] as const) {
      const { inserted, profileUserIds } = fixture(mode, profile);
      const response = await call(handler, method);
      expect([200, 201]).toContain(response.statusCode);
      expect(humanState(inserted)).toMatchObject({ color: 'cyan', shape: 'default', symbol: 'default' });
      expect(profileUserIds).toEqual(['synthetic-user']);
    }
  });
  it('reset applies human appearance without changing bot appearances', async () => {
    const { inserted } = fixture('reset');
    expect((await call(resetArcade, 'POST')).statusCode).toBe(200);
    const bots = inserted.filter(entry => entry.table === schema.gamePlayers && entry.value.userId === null).map(entry => JSON.parse(entry.value.robotState));
    expect(bots.map(bot => ({ name: bot.name, color: bot.color }))).toEqual([{ name: 'SIGMA', color: 'fuchsia' }, { name: 'OMEGA', color: 'orange' }, { name: 'DELTA', color: 'purple' }]);
    for (const bot of bots) { expect(bot.shape).toBeUndefined(); expect(bot.symbol).toBeUndefined(); }
  });
  it('resuming an existing arcade game preserves its prior appearance snapshot', async () => {
    const { inserted, existingPlayer, oldState } = fixture('arcade-existing');
    const response = await call(arcadeGame, 'GET');
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ gameId: 7 });
    expect(inserted).toEqual([]);
    expect(mocks.db.update).not.toHaveBeenCalled();
    expect(existingPlayer.robotState).toBe(oldState);
  });
});
