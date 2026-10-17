import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@neondatabase/neon-js/auth', () => ({
  createInternalNeonAuth: () => ({ adapter: {} }),
}));

import { getUserInfo, isTokenExpired, setAuthToken } from './authService';

const tokenFor = (payload: object) => {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const binary = Array.from(bytes, byte => String.fromCharCode(byte)).join('');
  return `header.${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.signature`;
};

afterEach(() => localStorage.clear());

describe('JWT display information and expiry', () => {
  it('reads unpadded Base64url and preserves UTF-8 user fields', () => {
    const payload = { sub: '用户😀\u083e', email: 'café@example.com', exp: 4102444800 };
    const token = tokenFor(payload);
    expect(token).toMatch(/[-_]/);
    setAuthToken(token);
    expect(isTokenExpired(token)).toBe(false);
    expect(getUserInfo()).toEqual({ userId: payload.sub, email: payload.email });
  });

  it('rejects expired, malformed and absent tokens', () => {
    for (const token of [tokenFor({ exp: 1 }), 'not-a-jwt', 'header.%%%.signature', null]) {
      expect(isTokenExpired(token)).toBe(true);
      if (token) setAuthToken(token);
      else localStorage.clear();
      expect(getUserInfo()).toBeNull();
    }
  });

  it('rejects display metadata without string identity claims', () => {
    for (const payload of [{ sub: 12, email: 'a@b.c' }, { sub: 'user' }, { sub: 'user', email: null }]) {
      setAuthToken(tokenFor(payload));
      expect(getUserInfo()).toBeNull();
    }
  });

  it('retains the existing behavior for payloads without expiry', () => {
    const token = tokenFor({ sub: 'user', email: 'user@example.com' });
    setAuthToken(token);
    expect(isTokenExpired(token)).toBe(false);
    expect(getUserInfo()).toEqual({ userId: 'user', email: 'user@example.com' });
  });
});
