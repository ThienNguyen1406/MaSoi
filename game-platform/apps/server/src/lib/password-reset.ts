/** Password reset links: 32 random bytes, stored only as HMAC(SESSION_SECRET, token); one use, short-lived. */
import type { Env } from '../env';
import { insertPasswordReset, invalidateResets } from './db';
import { newId } from './http';
import { resetPasswordMail, sendMail } from './mail';
import { hashSessionToken, newSessionToken } from './session';

export const SELF_RESET_TTL_MS = 30 * 60_000;
export const ADMIN_RESET_TTL_MS = 24 * 3600_000;
/** "Quên mật khẩu" mails per user per hour (stops mail-bombing one inbox). */
export const SELF_RESETS_PER_HOUR = 3;

/** The site origin comes from config, never from the request's Host header (link poisoning). */
export const siteOrigin = (env: Env): string => env.ALLOWED_ORIGINS.split(',')[0]!.trim();

/** Token goes in the #fragment so it never reaches server logs or Referer headers. */
export const resetLink = (origin: string, token: string): string => `${origin}/reset-password/#token=${token}`;

export async function issueReset(env: Env, userId: string, createdBy: string | null, ttlMs: number, now: number) {
  const token = newSessionToken();
  await env.DB.batch([
    invalidateResets(env.DB, userId, now),
    insertPasswordReset(env.DB, { id: newId('pr_'), userId, tokenHash: await hashSessionToken(env.SESSION_SECRET, token), expiresAt: now + ttlMs, createdBy }, now),
  ]);
  return resetLink(siteOrigin(env), token);
}

export const mailReset = (env: Env, to: string, displayName: string, link: string, ttlMs: number) =>
  sendMail(env, resetPasswordMail(to, displayName, link, ttlLabel(ttlMs)));

export const ttlLabel = (ms: number): string => (ms >= 7_200_000 ? `${Math.round(ms / 3_600_000)} giờ` : `${Math.round(ms / 60_000)} phút`);
