import { assertNotBanned, requireUser } from '../lib/auth';
import * as db from '../lib/db';
import { fail, json, newId } from '../lib/http';
import { fakeVerify, hashPassword, verifyPassword } from '../lib/password';
import { SESSION_TTL_MS, clearSessionCookie, hashSessionToken, newSessionToken, sessionCookie } from '../lib/session';
import { route, type Ctx } from './core';
import { SELF_RESETS_PER_HOUR, SELF_RESET_TTL_MS, issueReset, mailReset } from '../lib/password-reset';
import { forgotPasswordBody, guestBody, linkGuestBody, loginBody, registerBody, resetPasswordBody } from './schemas';

const GUEST_TTL_MS = 60 * 24 * 3600 * 1000;
const AUTH_IP_LIMIT = 10;

export const me = (u: { id: string; username: string; displayName: string; accountType: string; role: string; avatarKey?: string | null }) => ({
  id: u.id,
  username: u.username,
  displayName: u.displayName,
  accountType: u.accountType,
  role: u.role,
  avatarKey: u.avatarKey ?? null,
});

async function newSession(c: Ctx, userId: string) {
  const token = newSessionToken();
  const stmt = db.insertSession(c.env.DB, newId('s_'), userId, await hashSessionToken(c.env.SESSION_SECRET, token), c.now + SESSION_TTL_MS, c.now);
  return { stmt, cookie: sessionCookie(token, c.secure) };
}

async function userResponse(c: Ctx, userId: string, cookie?: string): Promise<Response> {
  const u = (await db.findUserById(c.env.DB, userId)) ?? fail(404, 'NOT_FOUND', 'Không tìm thấy người dùng');
  return json({ user: me(u) }, cookie ? { headers: { 'set-cookie': cookie } } : {});
}

const randomHex = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('');

export const authRoutes = [
  route('POST', '/auth/register', { auth: 'none', body: registerBody, ipLimit: AUTH_IP_LIMIT }, async (c) => {
    const id = newId('u_');
    const { stmt, cookie } = await newSession(c, id);
    const user = { id, username: c.body.username, email: c.body.email, passwordHash: await hashPassword(c.body.password), accountType: 'REGISTERED' as const, displayName: c.body.displayName };
    try {
      await c.env.DB.batch([...db.insertUser(c.env.DB, user, c.now), stmt]);
    } catch (e) {
      if (db.isUniqueError(e)) fail(409, 'USERNAME_TAKEN', 'Tên đăng nhập hoặc email đã được dùng');
      throw e;
    }
    return userResponse(c, id, cookie);
  }),

  route('POST', '/auth/login', { auth: 'none', body: loginBody, ipLimit: AUTH_IP_LIMIT }, async (c) => {
    const row = await db.findUserForLogin(c.env.DB, c.body.username);
    const ok = row?.passwordHash ? await verifyPassword(c.body.password, row.passwordHash) : await fakeVerify(c.body.password);
    if (!row || !ok) fail(401, 'INVALID_CREDENTIALS', 'Sai tên đăng nhập hoặc mật khẩu');
    await assertNotBanned(c.env.DB, row!.id, c.now);
    const { stmt, cookie } = await newSession(c, row!.id);
    await stmt.run();
    return userResponse(c, row!.id, cookie);
  }),

  route('POST', '/auth/guest', { auth: 'none', body: guestBody, ipLimit: AUTH_IP_LIMIT }, async (c) => {
    if (c.env.GUEST_ENABLED === '0') fail(403, 'GUEST_DISABLED', 'Tài khoản khách đã tắt. Hãy đăng ký tài khoản.');
    const id = newId('u_');
    const { stmt, cookie } = await newSession(c, id);
    const user = { id, username: `guest_${randomHex(6)}`, passwordHash: null, accountType: 'GUEST' as const, displayName: c.body.displayName };
    await c.env.DB.batch([...db.insertUser(c.env.DB, user, c.now), db.insertGuest(c.env.DB, id, c.now + GUEST_TTL_MS, c.now), stmt]);
    return userResponse(c, id, cookie);
  }),

  route('POST', '/auth/refresh', { auth: 'user', ipLimit: 30 }, async (c) => {
    const u = requireUser(c.user);
    const token = newSessionToken();
    const r = await db.rotateSession(c.env.DB, u.sessionId, await hashSessionToken(c.env.SESSION_SECRET, token), c.now + SESSION_TTL_MS, c.now);
    if (!r.meta.changes) fail(401, 'UNAUTHENTICATED', 'Phiên đăng nhập đã hết hạn');
    return json({ user: me(u) }, { headers: { 'set-cookie': sessionCookie(token, c.secure) } });
  }),

  route('POST', '/auth/logout', { auth: 'optional' }, async (c) => {
    if (c.user) await db.revokeSession(c.env.DB, c.user.sessionId, c.now);
    return json({ ok: true }, { headers: { 'set-cookie': clearSessionCookie(c.secure) } });
  }),

  route('POST', '/auth/link-guest', { auth: 'user', body: linkGuestBody, ipLimit: AUTH_IP_LIMIT }, async (c) => {
    const u = requireUser(c.user);
    if (u.accountType === 'REGISTERED') {
      // Idempotent retry: same username + password -> same answer.
      const row = await db.findUserById(c.env.DB, u.id);
      const same = row?.username.toLowerCase() === c.body.username.toLowerCase() && !!row.passwordHash && (await verifyPassword(c.body.password, row.passwordHash));
      if (!same) fail(409, 'NOT_GUEST', 'Tài khoản này không phải tài khoản khách');
      return userResponse(c, u.id);
    }
    try {
      await db.linkGuest(c.env.DB, u.id, c.body.username, await hashPassword(c.body.password), c.body.displayName, c.now, c.body.email);
    } catch (e) {
      if (db.isUniqueError(e)) fail(409, 'USERNAME_TAKEN', 'Tên đăng nhập hoặc email đã được dùng');
      throw e;
    }
    return userResponse(c, u.id);
  }),

  route('GET', '/users/me', { auth: 'user' }, async (c) => me(requireUser(c.user))),

  // Same answer whether or not the account exists or has an email (no account enumeration).
  route('POST', '/auth/forgot-password', { auth: 'none', body: forgotPasswordBody, ipLimit: 5 }, async (c) => {
    const u = await db.findUserForReset(c.env.DB, c.body.login);
    if (u?.email && (await db.countRecentResets(c.env.DB, u.id, c.now - 3_600_000)) < SELF_RESETS_PER_HOUR) {
      const link = await issueReset(c.env, u.id, null, SELF_RESET_TTL_MS, c.now);
      c.exec.waitUntil(mailReset(c.env, u.email, u.displayName, link, SELF_RESET_TTL_MS).catch(() => false));
    }
    return { ok: true };
  }),

  route('POST', '/auth/reset-password', { auth: 'none', body: resetPasswordBody, ipLimit: AUTH_IP_LIMIT }, async (c) => {
    const passwordHash = await hashPassword(c.body.password);
    const r = await db.consumePasswordReset(c.env.DB, await hashSessionToken(c.env.SESSION_SECRET, c.body.token), c.now);
    if (!r) fail(400, 'RESET_LINK_INVALID', 'Link đặt lại mật khẩu không hợp lệ hoặc đã hết hạn');
    await c.env.DB.batch([
      db.setPassword(c.env.DB, r!.userId, passwordHash, c.now),
      db.invalidateResets(c.env.DB, r!.userId, c.now),
      db.revokeUserSessions(c.env.DB, r!.userId, c.now),
    ]);
    return { ok: true };
  }),
];
