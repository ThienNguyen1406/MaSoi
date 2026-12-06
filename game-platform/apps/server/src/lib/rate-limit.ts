/** Fixed-window rate limit on the D1 `rate_limits` table. */
import { fail } from './http';

export const windowStart = (nowMs: number, windowMs: number): number => nowMs - (nowMs % windowMs);
export const rateKey = (scope: string, id: string, nowMs: number, windowMs: number): string => `${scope}:${id}:${windowStart(nowMs, windowMs)}`;

/** Increments the counter for this window; throws 429 RATE_LIMITED once `limit` is exceeded. */
export async function rateLimit(db: D1Database, scope: string, id: string, limit: number, windowMs = 60_000, nowMs = Date.now()): Promise<void> {
  const row = await db
    .prepare('INSERT INTO rate_limits (key, count, expires_at) VALUES (?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count')
    .bind(rateKey(scope, id, nowMs, windowMs), windowStart(nowMs, windowMs) + windowMs)
    .first<{ count: number }>();
  if ((row?.count ?? 0) > limit) {
    const retryAfter = Math.ceil((windowStart(nowMs, windowMs) + windowMs - nowMs) / 1000);
    fail(429, 'RATE_LIMITED', 'Bạn thao tác quá nhanh, thử lại sau', { retryAfter });
  }
}

export const purgeExpired = (db: D1Database, nowMs = Date.now()) =>
  db.prepare('DELETE FROM rate_limits WHERE expires_at < ?1').bind(nowMs).run();
