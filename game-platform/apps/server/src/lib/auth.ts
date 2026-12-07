/** Session resolution + authorization guards. Role and ban state always come from D1, never from the client. */
import type { Env } from '../env';
import { activeBan, findSessionUser, touchSession, type SessionUser } from './db';
import { fail } from './http';
import { SESSION_COOKIE, SESSION_RENEW_AFTER_MS, SESSION_TTL_MS, hashSessionToken, readCookie } from './session';

export interface ResolvedSession {
  user: SessionUser;
  token: string;
  /** Sliding expiry was pushed forward: the cookie should be re-sent. */
  renewed: boolean;
}

export async function loadSession(env: Env, req: Request, now: number): Promise<ResolvedSession | null> {
  const token = readCookie(req.headers.get('cookie'), SESSION_COOKIE);
  if (!token || token.length > 128) return null;
  const user = await findSessionUser(env.DB, await hashSessionToken(env.SESSION_SECRET, token), now);
  if (!user) return null;
  const renewed = user.expiresAt - now < SESSION_TTL_MS - SESSION_RENEW_AFTER_MS;
  if (renewed) await touchSession(env.DB, user.sessionId, now + SESSION_TTL_MS, now);
  return { user, token, renewed };
}

export function requireUser(user: SessionUser | null): SessionUser {
  return user ?? fail(401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập');
}

export function requireAdmin(user: SessionUser | null): SessionUser {
  const u = requireUser(user);
  return u.role === 'ADMIN' ? u : fail(403, 'FORBIDDEN', 'Bạn không có quyền');
}

/** Admin accounts only administer: no rooms, wallet or friends. */
export function requirePlayer(user: SessionUser | null): SessionUser {
  const u = requireUser(user);
  return u.role === 'ADMIN' ? fail(403, 'ADMIN_CANNOT_PLAY', 'Tài khoản quản trị không tham gia chơi') : u;
}

/** Platform features (wallet, friends) are for registered accounts only. */
export function requireMember(user: SessionUser | null): SessionUser {
  const u = requirePlayer(user);
  return u.accountType === 'REGISTERED' ? u : fail(403, 'NOT_REGISTERED', 'Hãy nâng cấp tài khoản để dùng tính năng này');
}

export async function assertNotBanned(db: D1Database, userId: string, now: number): Promise<void> {
  const ban = await activeBan(db, userId, now);
  if (ban) fail(403, 'BANNED', 'Tài khoản đang bị khóa', { reason: ban.reason, endsAt: ban.endsAt });
}
