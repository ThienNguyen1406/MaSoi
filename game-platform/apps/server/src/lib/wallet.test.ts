import { beforeEach, describe, expect, it } from 'vitest';
import { testDb } from './test-db';
import { claimCheckin, vnDay, walletView } from './wallet';

let db: D1Database;
beforeEach(() => {
  ({ db } = testDb(
    "CREATE TABLE users (id TEXT PRIMARY KEY); INSERT INTO users VALUES ('u1'), ('u2')",
    '0010_wallet.sql',
  ));
});

const at = (iso: string) => Date.parse(iso);

describe('daily check-in', () => {
  it('uses the Vietnam calendar day', () => {
    expect(vnDay(at('2026-12-07T16:59:00Z'))).toBe('2026-12-07');
    expect(vnDay(at('2026-12-07T17:00:00Z'))).toBe('2026-12-08');
  });

  it('pays once a day, even for concurrent requests', async () => {
    const now = at('2026-12-07T03:00:00Z');
    const paid = await Promise.all([claimCheckin(db, 'u1', now), claimCheckin(db, 'u1', now), claimCheckin(db, 'u1', now + 1000)]);
    expect(paid.sort()).toEqual([0, 0, 100]);
    expect((await walletView(db, 'u1', now)).balance).toBe(100);
    expect(await claimCheckin(db, 'u2', now)).toBe(100);
  });

  it('grows with the streak and resets after a missed day', async () => {
    const day = (d: number) => at('2026-12-01T03:00:00Z') + d * 86_400_000;
    expect(await claimCheckin(db, 'u1', day(0))).toBe(100);
    expect(await claimCheckin(db, 'u1', day(1))).toBe(120);
    expect((await walletView(db, 'u1', day(2))).checkin).toMatchObject({ claimed: false, streak: 2, nextReward: 140 });
    expect(await claimCheckin(db, 'u1', day(3))).toBe(100);
    expect((await walletView(db, 'u1', day(3))).balance).toBe(320);
  });
});
