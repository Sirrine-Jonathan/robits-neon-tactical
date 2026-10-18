import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ db: { select: vi.fn(), insert: vi.fn(), update: vi.fn() } }));
vi.mock('../../netlify/functions/utils/auth', () => ({ verifyNeonToken: async () => ({ userId: 'viewer' }) }));
vi.mock('../../netlify/functions/utils/db', () => ({ getDbClient: () => mocks.db }));
import { handler } from '../../netlify/functions/update-presence';
let conflict: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.db.select.mockReturnValue({ from: () => ({ where: () => ({ limit: async () => [{ id: 1 }] }) }) });
  conflict = vi.fn().mockResolvedValue(undefined);
  mocks.db.insert.mockReturnValue({ values: () => ({ onConflictDoUpdate: conflict }) });
  mocks.db.update.mockReturnValue({ set: () => ({ where: async () => undefined }) });
});
const request = (body: string) => handler({ httpMethod: 'POST', headers: { authorization: 'Bearer test' }, body } as any, {} as any, () => {}) as Promise<any>;
it('uses a conflict-safe write for simultaneous heartbeats', async () => {
  const responses = await Promise.all([request('{"gameId":1}'), request('{"gameId":1}')]);
  expect(responses.map(r => r.statusCode)).toEqual([200, 200]);
  expect(conflict).toHaveBeenCalledTimes(2);
});
it.each(['{', '{"gameId":-1}', '{"gameId":1.5}', '{"gameId":"1"}'])('rejects invalid payload %s', async body => {
  const response = await request(body);
  expect(response.statusCode).toBe(400);
  expect(response.headers['Content-Type']).toBe('application/json');
  expect(mocks.db.insert).not.toHaveBeenCalled();
});
it('denies authenticated nonparticipants without writing presence', async () => {
  mocks.db.select.mockReturnValue({ from: () => ({ where: () => ({ limit: async () => [] }) }) });
  const response = await request('{"gameId":1}');
  expect(response.statusCode).toBe(403);
  expect(response.headers['Content-Type']).toBe('application/json');
  expect(mocks.db.insert).not.toHaveBeenCalled();
});
it('does not return internal database errors', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  conflict.mockRejectedValue(new Error('private database details'));
  const response = await request('{"gameId":1}');
  expect(response.statusCode).toBe(500);
  expect(response.body).not.toContain('private database details');
  log.mockRestore();
});
