import { describe, expect, it } from 'vitest';
import type { Env } from '../env';
import { matchRoute, page, parseCursor, route } from './core';
import { handleApi, routes } from './router';
import { ROOM_CODE_ALPHABET, newRoomCode } from './rooms';

const env = { ALLOWED_ORIGINS: 'http://localhost:3000, http://localhost:8787' } as Env;
const ctx = { waitUntil() {} } as unknown as ExecutionContext;

describe('route matching', () => {
  it('extracts params and separates methods', () => {
    const m = matchRoute(routes, 'POST', '/rooms/r_abc/join-ticket');
    expect(m && m !== 'METHOD' && m.params).toEqual({ roomId: 'r_abc' });
    const byCode = matchRoute(routes, 'GET', '/rooms/by-code/ABC234');
    expect(byCode && byCode !== 'METHOD' && byCode.params).toEqual({ code: 'ABC234' });
    expect(matchRoute(routes, 'DELETE', '/rooms')).toBe('METHOD');
    expect(matchRoute(routes, 'GET', '/nope')).toBeNull();
  });
  it('params reject odd characters', () => {
    const r = [route('GET', '/x/:id', { auth: 'none' }, async () => ({}))];
    expect(matchRoute(r, 'GET', '/x/a%2Fb')).toBeNull();
    expect(matchRoute(r, 'GET', '/x/' + 'a'.repeat(65))).toBeNull();
  });
  it('every route is unique', () => {
    const keys = routes.map((r) => r.method + r.pattern.source);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('cursor + paging', () => {
  it('round-trips', () => {
    const rows = [1, 2, 3].map((i) => ({ id: `r_${i}`, t: 100 - i }));
    const p = page(rows, 2, 't', 'id');
    expect(p.items).toHaveLength(2);
    expect(parseCursor(p.nextCursor)).toEqual({ t: 98, id: 'r_2' });
    expect(page(rows, 3, 't', 'id').nextCursor).toBeNull();
    expect(parseCursor(null).t).toBe(Number.MAX_SAFE_INTEGER);
    expect(() => parseCursor('abc')).toThrow();
    expect(() => parseCursor('1:bad id')).toThrow();
  });
});

describe('room codes', () => {
  it('6 chars from the unambiguous alphabet', () => {
    for (let i = 0; i < 50; i++) expect(newRoomCode()).toMatch(new RegExp(`^[${ROOM_CODE_ALPHABET}]{6}$`));
    expect(ROOM_CODE_ALPHABET).toHaveLength(32);
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[01IO]/);
  });
});

describe('handleApi (no D1 needed)', () => {
  const call = (path: string, init: RequestInit = {}) => handleApi(new Request('http://localhost:8787/api/v1' + path, init), env, ctx, 'req_t');

  it('preflight for an allowed origin', async () => {
    const res = await call('/rooms', { method: 'OPTIONS', headers: { origin: 'http://localhost:3000' } });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
    expect(res.headers.get('access-control-allow-headers')).toContain('x-gp-csrf');
  });
  it('no CORS headers for other origins', async () => {
    const res = await call('/rooms', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
  it('state-changing request without CSRF header -> 403 envelope with request id', async () => {
    const res = await call('/auth/login', { method: 'POST', body: '{}' });
    expect(res.status).toBe(403);
    expect(res.headers.get('x-request-id')).toBe('req_t');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await res.json()).toMatchObject({ error: { code: 'CSRF', requestId: 'req_t' } });
  });
  it('body over 16 KB -> 413, bad JSON -> 400, schema -> 400', async () => {
    const h = { 'x-gp-csrf': '1' };
    expect((await call('/auth/login', { method: 'POST', headers: h, body: 'x'.repeat(17_000) })).status).toBe(413);
    expect(await (await call('/auth/login', { method: 'POST', headers: h, body: '{' })).json()).toMatchObject({ error: { code: 'INVALID_JSON' } });
    const v = await call('/auth/register', { method: 'POST', headers: h, body: JSON.stringify({ username: 'a b', password: 'short', displayName: '' }) });
    expect(v.status).toBe(400);
    expect(((await v.json()) as any).error.details.issues.map((i: any) => i.path).sort()).toEqual(['displayName', 'password', 'username']);
  });
  it('admin dashboard reads need a session', async () => {
    for (const path of ['/admin/games', '/admin/users', '/admin/rooms', '/admin/matches']) {
      const res = await call(path);
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
    }
  });
  it('404 and 405', async () => {
    expect((await call('/nope')).status).toBe(404);
    expect((await call('/games', { method: 'DELETE', headers: { 'x-gp-csrf': '1' } })).status).toBe(405);
  });
});
