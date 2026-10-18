import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

// Exercise the real handlers while replacing only their external dependencies.
// No database, auth service, AI request, or environment file is used.
async function fixture(handlerName: string, options: {
  solo?: boolean; expired?: boolean; stored?: number[]; executed?: boolean; viewers?: string[];
} = {}) {
  const { solo = false, expired = true, stored = [], executed = true, viewers = [] } = options;
  const schema: any = Object.fromEntries(['games', 'gamePlayers', 'gameMoves', 'presence', 'notifications', 'turnResults', 'users'].map(table =>
    [table, new Proxy({ table }, { get: (target: any, key) => target[key] ?? { table, column: key } })]));
  const players = [
    { id: 1, gameId: 7, userId: 'actor', team: 'PLAYER_1', robotState: '{"name":"Human"}' },
    { id: 2, gameId: 7, userId: solo ? null : 'guest', team: 'PLAYER_2', robotState: '{"name":"Opponent"}' },
  ];
  const game = { gameId: 7, currentTurn: 2, status: 'active', isSingleplayer: solo,
    lastTurnAt: new Date(Date.now() - (expired ? 25 : 1) * 3600000), settings: '{}' };
  const humanMoves = [{ id: 'human-command', type: 'MOVE_FORWARD' }];
  const tables: Record<string, any[]> = { games: [game], gamePlayers: players,
    gameMoves: stored.map(playerId => ({ gameId: 7, turnNumber: 2, playerId, moves: '[]' })),
    presence: viewers.map(userId => ({ userId, gameId: 7, lastSeenAt: new Date() })),
    notifications: [], turnResults: [], users: [] };
  const writes: any[] = [], executions: any[][] = [];
  let presenceReads = 0;
  const db = {
    select: () => ({ from: (table: any) => {
      if (table === schema.presence) presenceReads++;
      let predicate = (_: any) => true;
      let maximum = Infinity;
      const query: any = {
        where: (filter: any) => { predicate = filter; return query; },
        limit: (count: number) => { maximum = count; return query; },
        orderBy: () => query, leftJoin: () => query,
        then: (resolve: any, reject: any) => Promise.resolve(tables[table.table].filter(predicate).slice(0, maximum)).then(resolve, reject),
      };
      return query;
    } }),
    insert: (table: any) => ({ values: async (value: any) => {
      writes.push({ table: table.table, value });
      tables[table.table].push(...(Array.isArray(value) ? value : [value]));
    } }),
  };
  const dependencies: Record<string, any> = {
    '../../db/schema': schema,
    'drizzle-orm': { eq: (column: any, value: any) => (row: any) => row[column.column] === value,
      and: (...filters: any[]) => (row: any) => filters.every(filter => filter(row)),
      gt: (column: any, value: any) => (row: any) => row[column.column] > value,
      like: () => () => true },
    './utils/auth': { verifyNeonToken: async () => ({ userId: 'actor' }) },
    './gameEngine': { processTurnExecution: async (...args: any[]) => {
      executions.push(args[4].map((move: any) => ({ ...move })));
      if (executed) game.currentTurn++;
      return executed;
    } },
    '../../services/geminiService': { getEnemyMove: async () => ({ commands: ['STAY'] }) },
    '../../src/types': { Team: { PLAYER: 'PLAYER', ENEMY: 'ENEMY' } },
    './utils/db': { getDbClient: () => db },
  };
  let source = readFileSync(`netlify/functions/${handlerName}.ts`, 'utf8');
  // Controlled baseline: transpile the old expression in memory, never alter production sources.
  if (process.env.DEADLINE_TEST_BASELINE === '1') source = source.replace('!game.isSingleplayer && ', '');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports: any = {};
  runInNewContext(code, { exports, require: (key: string) => {
    if (!(key in dependencies)) throw new Error(`Unexpected dependency: ${key}`);
    return dependencies[key];
  }, console: { log() {}, warn() {}, error() {} }, Date, Set, Math });
  const result = await exports.handler({ httpMethod: handlerName === 'submit-moves' ? 'POST' : 'GET',
    path: '/get-game-state/7', headers: { Authorization: 'Bearer synthetic' },
    body: JSON.stringify({ gameId: 7, turnNumber: 2, moves: humanMoves }) });
  return { status: result.statusCode, body: JSON.parse(result.body), writes, executions, humanMoves, presenceReads };
}

describe('singleplayer deadlines through actual request handlers', () => {
  it('persists an expired solo human program and executes it together with the AI program', async () => {
    const result = await fixture('submit-moves', { solo: true });
    expect(result.status).toBe(200);
    expect(result.body.turnExecuted).toBe(true);
    const programs = result.writes.filter(write => write.table === 'gameMoves');
    expect(programs.map(write => write.value.playerId)).toEqual([1, 2]);
    expect(JSON.parse(programs[0].value.moves)).toEqual(result.humanMoves);
    expect(result.executions.map(moves => moves.map(move => move.playerId))).toEqual([[1, 2]]);
    expect(result.writes.filter(write => write.table === 'notifications')).toEqual([]);
  });

  it('does not advance an expired idle solo game when polled', async () => {
    const result = await fixture('get-game-state', { solo: true });
    expect(result.status).toBe(200);
    expect(result.executions).toEqual([]);
    expect(result.body.currentTurn).toBe(2);
    expect(result.body.hasLockedMoves).toBe(false);
  });

  it('still executes a solo turn once both programs exist', async () => {
    const result = await fixture('get-game-state', { solo: true, stored: [1, 2] });
    expect(result.status).toBe(200);
    expect(result.executions.map(moves => moves.map(move => move.playerId))).toEqual([[1, 2]]);
    expect(result.body.currentTurn).toBe(3);
  });

  for (const stored of [[], [2]]) {
    it(`preserves expired multiplayer submission forfeiture with ${stored.length} stored programs`, async () => {
      const result = await fixture('submit-moves', { stored });
      expect(result.status).toBe(200);
      expect(result.body.turnExecuted).toBe(true);
      expect(result.writes.filter(write => write.table === 'gameMoves')).toEqual([]);
      expect(result.executions.map(moves => moves.map(move => move.playerId))).toEqual([stored]);
      expect(result.writes.filter(write => write.table === 'notifications')[0].value.map((value: any) => value.userId)).toEqual(['guest']);
    });
    it(`preserves expired multiplayer polling execution with ${stored.length} stored programs`, async () => {
      const result = await fixture('get-game-state', { stored });
      expect(result.status).toBe(200);
      expect(result.executions.map(moves => moves.map(move => move.playerId))).toEqual([stored]);
      expect(result.body.currentTurn).toBe(3);
    });
  }

  it('suppresses multiplayer reminders for a participant currently viewing the game', async () => {
    const result = await fixture('submit-moves', { stored: [2], viewers: ['guest'] });
    expect(result.body.turnExecuted).toBe(true);
    expect(result.presenceReads).toBe(1);
    expect(result.writes.filter(write => write.table === 'notifications')).toEqual([]);
  });

  it('does not read presence or send reminders if the executor loses the execution race', async () => {
    const result = await fixture('submit-moves', { stored: [2], executed: false });
    expect(result.status).toBe(200);
    expect(result.body.turnExecuted).toBe(false);
    expect(result.executions).toHaveLength(1);
    expect(result.presenceReads).toBe(0);
    expect(result.writes.filter(write => write.table === 'notifications')).toEqual([]);
  });

  it('persists fresh multiplayer submissions without executing an incomplete turn', async () => {
    const result = await fixture('submit-moves', { expired: false });
    expect(result.status).toBe(200);
    expect(result.body.turnExecuted).toBe(false);
    expect(result.writes.filter(write => write.table === 'gameMoves').map(write => write.value.playerId)).toEqual([1]);
    expect(result.executions).toEqual([]);
  });
});
