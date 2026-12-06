import { describe, expect, it } from 'vitest';
import type { Env } from '../env';
import { AVATAR_MAX_BYTES, newAvatarKey, sniffImage } from '../lib/image';
import { matchRoute } from './core';
import { handleApi, routes } from './router';
import { changePasswordBody, profilePatchBody } from './schemas';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const store = new Map<string, { bytes: Uint8Array; type: string }>([['u_1/abc', { bytes: PNG, type: 'image/png' }], ['u_1/html', { bytes: PNG, type: 'text/html' }]]);
const AVATARS = {
  async get(key: string) {
    const o = store.get(key);
    return o ? { body: o.bytes, httpMetadata: { contentType: o.type } } : null;
  },
} as unknown as R2Bucket;
const env = { ALLOWED_ORIGINS: 'http://localhost:8790', AVATARS } as Env;
const ctx = { waitUntil() {} } as unknown as ExecutionContext;
const call = (path: string, init: RequestInit = {}) => handleApi(new Request('http://localhost:8790/api/v1' + path, init), env, ctx, 'req_t');

describe('avatar images', () => {
  it('sniffs type from magic bytes', () => {
    expect(sniffImage(PNG)).toBe('image/png');
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImage(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(sniffImage(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
    expect(sniffImage(new TextEncoder().encode('GIF89a'))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
  it('keys fit the avatar route params', () => {
    const key = newAvatarKey('u_abc123');
    expect(key).toMatch(/^u_abc123\/[0-9a-f]{32}$/);
    const m = matchRoute(routes, 'GET', '/avatars/' + key);
    expect(m && m !== 'METHOD' && m.params).toEqual({ userId: 'u_abc123', file: key.split('/')[1] });
    expect(AVATAR_MAX_BYTES).toBe(512 * 1024);
  });
  it('serves stored images with safe headers; refuses non-images and unknown keys', async () => {
    const res = await call('/avatars/u_1/abc');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain('sandbox');
    expect(res.headers.get('cache-control')).toContain('immutable');
    expect((await call('/avatars/u_1/html')).status).toBe(404);
    expect((await call('/avatars/u_1/none')).status).toBe(404);
  });
  it('no R2 binding -> avatars are simply not found', async () => {
    const res = await handleApi(new Request('http://localhost:8790/api/v1/avatars/u_1/abc'), { ALLOWED_ORIGINS: '' } as Env, ctx, 'req_t');
    expect(res.status).toBe(404);
  });
});

describe('own profile routes', () => {
  it('/users/me/profile is the private route, not /users/:id/profile', () => {
    const m = matchRoute(routes, 'GET', '/users/me/profile');
    expect(m && m !== 'METHOD' && m.route.auth).toBe('user');
  });
  it('need a session', async () => {
    const w = { 'x-gp-csrf': '1', 'content-type': 'application/json' };
    expect((await call('/users/me/profile')).status).toBe(401);
    expect((await call('/users/me/profile', { method: 'PATCH', headers: w, body: '{}' })).status).toBe(401);
    expect((await call('/users/me/avatar', { method: 'POST', headers: { 'x-gp-csrf': '1' }, body: PNG })).status).toBe(401);
    expect((await call('/users/me/password', { method: 'POST', headers: w, body: JSON.stringify({ currentPassword: 'x', newPassword: '12345678' }) })).status).toBe(401);
    expect((await call('/admin/users/u_1/avatar', { method: 'DELETE', headers: w })).status).toBe(401);
  });
  it('schemas', () => {
    expect(profilePatchBody.parse({ displayName: ' An ', bio: ' hi ' })).toEqual({ displayName: 'An', bio: 'hi' });
    expect(profilePatchBody.safeParse({ email: '' }).success).toBe(true);
    expect(profilePatchBody.safeParse({ email: 'nope' }).success).toBe(false);
    expect(profilePatchBody.safeParse({ bio: 'x'.repeat(201) }).success).toBe(false);
    expect(profilePatchBody.safeParse({ displayName: '' }).success).toBe(false);
    expect(changePasswordBody.safeParse({ currentPassword: 'a', newPassword: 'short' }).success).toBe(false);
  });
});
