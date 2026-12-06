import { describe, expect, it } from 'vitest';
import { clearSessionCookie, hashSessionToken, newSessionToken, readCookie, sessionCookie } from './session';

describe('session', () => {
  it('tokens are 32 random bytes, base64url', () => {
    const t = newSessionToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newSessionToken()).not.toBe(t);
  });
  it('hash is deterministic per secret and hides the token', async () => {
    const a = await hashSessionToken('s1', 'tok');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashSessionToken('s1', 'tok')).toBe(a);
    expect(await hashSessionToken('s2', 'tok')).not.toBe(a);
    expect(a).not.toContain('tok');
  });
  it('cookie attributes', () => {
    expect(sessionCookie('abc', true)).toBe('gp_session=abc; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000; Secure');
    expect(sessionCookie('abc', false)).not.toContain('Secure');
    expect(clearSessionCookie(false)).toContain('Max-Age=0');
  });
  it('readCookie', () => {
    expect(readCookie('a=1; gp_session=xyz; b=2', 'gp_session')).toBe('xyz');
    expect(readCookie('xgp_session=1', 'gp_session')).toBeNull();
    expect(readCookie(null, 'gp_session')).toBeNull();
  });
});
