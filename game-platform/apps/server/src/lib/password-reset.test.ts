import { describe, expect, it } from 'vitest';
import type { Env } from '../env';
import { forgotPasswordBody, linkGuestBody, resetPasswordBody } from '../api/schemas';
import { handleApi } from '../api/router';
import { resetPasswordMail, sendMail } from './mail';
import { resetLink, siteOrigin, ttlLabel } from './password-reset';
import { newSessionToken } from './session';

const env = { ALLOWED_ORIGINS: 'https://game.langbeo.click, http://localhost:8790' } as Env;
const ctx = { waitUntil() {} } as unknown as ExecutionContext;
const post = (path: string, body: unknown) =>
  handleApi(new Request('http://localhost:8787/api/v1' + path, { method: 'POST', headers: { 'x-gp-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, ctx, 'req_t');

describe('password reset', () => {
  it('link uses the configured origin and keeps the token in the fragment', () => {
    expect(siteOrigin(env)).toBe('https://game.langbeo.click');
    expect(resetLink('https://game.langbeo.click', 'abc')).toBe('https://game.langbeo.click/reset-password/#token=abc');
  });
  it('tokens fit the reset schema', () => {
    for (let i = 0; i < 20; i++) expect(resetPasswordBody.safeParse({ token: newSessionToken(), password: '12345678' }).success).toBe(true);
    expect(resetPasswordBody.safeParse({ token: 'short', password: '12345678' }).success).toBe(false);
    expect(resetPasswordBody.safeParse({ token: newSessionToken(), password: 'short' }).success).toBe(false);
    expect(forgotPasswordBody.safeParse({ login: ' ab ' }).success).toBe(false);
    expect(forgotPasswordBody.parse({ login: ' an@x.vn ' }).login).toBe('an@x.vn');
    expect(linkGuestBody.safeParse({ username: 'abc', password: '12345678', email: 'nope' }).success).toBe(false);
  });
  it('ttl label', () => {
    expect(ttlLabel(30 * 60_000)).toBe('30 phút');
    expect(ttlLabel(24 * 3_600_000)).toBe('24 giờ');
  });
  it('mail escapes the display name in HTML', () => {
    const m = resetPasswordMail('a@x.vn', '<b>An</b>', 'https://x/reset-password/#token=t', '30 phút');
    expect(m.html).not.toContain('<b>An</b>');
    expect(m.html).toContain('&#60;b&#62;An');
    expect(m.text).toContain('https://x/reset-password/#token=t');
  });
  it('no API key -> nothing is sent', async () => {
    expect(await sendMail(env, resetPasswordMail('a@x.vn', 'An', 'l', '30 phút'))).toBe(false);
  });
  it('routes validate before touching D1, admin route needs a session', async () => {
    expect((await post('/auth/forgot-password', { login: 'x' })).status).toBe(400);
    expect((await post('/auth/reset-password', { token: 'bad', password: '12345678' })).status).toBe(400);
    expect((await post('/admin/users/u_1/password-reset', {})).status).toBe(401);
  });
});
