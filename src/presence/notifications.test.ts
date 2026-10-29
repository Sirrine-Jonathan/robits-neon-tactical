// Integration acceptance: actual submit-moves handler, all identities and persistence synthetic.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
const mocks = vi.hoisted(() => ({ db: null as any, execute: vi.fn(), ai: vi.fn() }));
vi.mock('../../netlify/functions/utils/auth', () => ({ verifyNeonToken: async () => ({ userId: 'actor' }) }));
vi.mock('../../netlify/functions/utils/db', () => ({ getDbClient: () => mocks.db }));
vi.mock('../../netlify/functions/gameEngine', () => ({ processTurnExecution: mocks.execute }));
vi.mock('../../services/geminiService', () => ({ getEnemyMove: mocks.ai }));
import { handler } from '../../netlify/functions/submit-moves';
import * as schema from '../../db/schema';

const clock = new Date('2026-10-16T12:00:00Z');
function fixture(executed = true, ready = true, presenceReadFails = false) {
  vi.useFakeTimers(); vi.setSystemTime(clock);
  const ids = ['actor', 'active', 'absent', 'expired', 'other-game', 'boundary', null];
  const players = ids.map((userId, i) => ({ id: i + 1, userId, team: `PLAYER_${i + 1}`, robotState: '{}' }));
  const presence = [
    { userId: 'actor', gameId: 7, lastSeenAt: clock },
    { userId: 'active', gameId: 7, lastSeenAt: new Date(clock.getTime() - 60_000) },
    { userId: 'expired', gameId: 7, lastSeenAt: new Date(clock.getTime() - 301_000) },
    { userId: 'other-game', gameId: 8, lastSeenAt: clock },
    { userId: 'boundary', gameId: 7, lastSeenAt: new Date(clock.getTime() - 300_000) },
  ];
  const notifications: any[] = [];
  const presenceQueries: {sql: string; params: any[]}[] = [];
  let playerReads = 0, moveReads = 0;
  mocks.execute.mockReset().mockResolvedValue(executed);
  mocks.ai.mockReset();
  mocks.db = {
    select: () => ({ from: (table: any) => {
      let condition: any;
      const q: any = { where: (value: any) => { condition = value; return q; }, limit: () => q, then: (resolve: any, reject: any) => {
        let rows: any[] = [];
        if (table === schema.gamePlayers) rows = ++playerReads === 1 ? [players[0]] : players;
        if (table === schema.games) rows = [{ gameId: 7, status: 'active', currentTurn: 2, lastTurnAt: clock, isSingleplayer: false }];
        if (table === schema.gameMoves) rows = ++moveReads === 1 ? [] : players.slice(0, ready ? undefined : 1).map(p => ({ playerId: p.id, turnNumber: 2, moves: '[]' }));
        if (table === schema.presence) {
          const query = new PgDialect().sqlToQuery(condition);
          presenceQueries.push(query);
          const [gameId, cutoff] = query.params as [number, Date];
          rows = presence.filter(p => p.gameId === gameId && p.lastSeenAt > new Date(cutoff));
        }
        if (table === schema.presence && presenceReadFails) {
          return Promise.reject(new Error('presence migration unavailable')).then(resolve, reject);
        }
        return Promise.resolve(rows).then(resolve, reject);
      } }; return q;
    } }),
    insert: (table: any) => ({ values: async (value: any) => { if (table === schema.notifications) notifications.push(...value); } }),
  };
  return { notifications, presenceQueries };
}
async function submit() {
  const response: any = await handler({ httpMethod: 'POST', headers: { authorization: 'Bearer synthetic' }, body: JSON.stringify({ gameId: 7, turnNumber: 2, moves: [] }) } as any, {} as any, () => {});
  expect(response.statusCode).toBe(200);
  return JSON.parse(response.body);
}
afterEach(() => vi.useRealTimers());
describe('turn execution presence notification integration', () => {
  it('suppresses same-game active viewers, excludes actor/bot, and notifies absent, expired, other-game and boundary viewers', async () => {
    const { notifications, presenceQueries } = fixture();
    expect((await submit()).turnExecuted).toBe(true);
    expect(mocks.execute).toHaveBeenCalledTimes(1);
    expect(mocks.ai).not.toHaveBeenCalled();
    expect(notifications.map(n => n.userId)).toEqual(['absent', 'expired', 'other-game', 'boundary']);
    for (const notification of notifications) {
      expect(notification.type).toBe('turn_execution');
      expect(JSON.parse(notification.payload)).toEqual({ gameId: 7, turnNumber: 2 });
    }
    expect(presenceQueries).toHaveLength(1);
    expect(presenceQueries[0].sql).toMatch(/"presence"\."game_id" = \$1/);
    expect(presenceQueries[0].sql).toMatch(/"presence"\."last_seen_at" > \$2/);
    expect(presenceQueries[0].params[0]).toBe(7);
    expect(new Date(presenceQueries[0].params[1] as string).toISOString()).toBe('2026-10-16T11:55:00.000Z');
  });
  it('does not query presence or notify when another worker prevents execution', async () => {
    const { notifications, presenceQueries } = fixture(false);
    expect((await submit()).turnExecuted).toBe(false);
    expect(mocks.execute).toHaveBeenCalledTimes(1);
    expect(presenceQueries).toEqual([]);
    expect(notifications).toEqual([]);
  });
  it('keeps a committed turn successful when the post-execution presence lookup fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { notifications } = fixture(true, true, true);
      expect((await submit()).turnExecuted).toBe(true);
      expect(mocks.execute).toHaveBeenCalledTimes(1);
      expect(notifications).toEqual([]);
      expect(warn).toHaveBeenCalledWith('[submit-moves] Turn reminders were not delivered after execution.');
    } finally {
      warn.mockRestore();
    }
  });
  it('does not execute or notify before all players lock moves', async () => {
    const { notifications, presenceQueries } = fixture(true, false);
    expect((await submit()).turnExecuted).toBe(false);
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(presenceQueries).toEqual([]);
    expect(notifications).toEqual([]);
  });
});
