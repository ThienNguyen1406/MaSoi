import { describe, expect, it } from 'vitest';
import { HttpError } from './http';
import { rateKey, rateLimit, windowStart } from './rate-limit';

/** Minimal D1 stand-in for the single upsert rateLimit runs. */
function fakeDb() {
  const counts = new Map<string, number>();
  return {
    prepare: () => ({
      bind: (key: string) => ({
        first: async () => {
          counts.set(key, (counts.get(key) ?? 0) + 1);
          return { count: counts.get(key) };
        },
      }),
    }),
  } as unknown as D1Database;
}

describe('rate limit', () => {
  it('window math', () => {
    expect(windowStart(125_000, 60_000)).toBe(120_000);
    expect(rateKey('ip', '1.2.3.4', 179_999, 60_000)).toBe('ip:1.2.3.4:120000');
    expect(rateKey('ip', '1.2.3.4', 180_000, 60_000)).toBe('ip:1.2.3.4:180000');
  });
  it('allows `limit` hits per window, then 429 with retryAfter, resets next window', async () => {
    const db = fakeDb();
    for (let i = 0; i < 3; i++) await rateLimit(db, 's', 'u1', 3, 60_000, 130_000);
    const err = await rateLimit(db, 's', 'u1', 3, 60_000, 130_000).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(429);
    expect(err.code).toBe('RATE_LIMITED');
    expect(err.details.retryAfter).toBe(50);
    await expect(rateLimit(db, 's', 'u1', 3, 60_000, 180_000)).resolves.toBeUndefined();
    await expect(rateLimit(db, 's', 'u2', 3, 60_000, 130_000)).resolves.toBeUndefined();
  });
});
