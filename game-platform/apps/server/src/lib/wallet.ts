/** Virtual coins and the daily check-in. Coins only ever enter through server code; no route takes an amount or a date. */
export const CHECKIN_REWARDS = [100, 120, 140, 160, 180, 200, 300];
const DAY_MS = 86_400_000;

/** Calendar day in Asia/Ho_Chi_Minh (UTC+7, no daylight saving). */
export const vnDay = (now: number): string => new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);

/** ISO week key (Monday-based) in Asia/Ho_Chi_Minh for weekly missions. */
export function vnWeek(now: number): string {
  const vn = new Date(now + 7 * 3_600_000);
  const dow = (vn.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  const monday = new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate() - dow));
  return monday.toISOString().slice(0, 10);
}

/** Consecutive check-in days ending today, or yesterday when today is not claimed yet. */
export function streakOf(days: readonly string[], now: number): number {
  const have = new Set(days);
  let t = have.has(vnDay(now)) ? now : now - DAY_MS;
  let n = 0;
  for (; have.has(vnDay(t)); t -= DAY_MS) n++;
  return n;
}

export const rewardFor = (streakDay: number): number => CHECKIN_REWARDS[Math.min(streakDay, CHECKIN_REWARDS.length) - 1]!;

export async function checkinDays(db: D1Database, userId: string): Promise<string[]> {
  const r = await db
    .prepare("SELECT reference_id AS day FROM wallet_transactions WHERE user_id = ?1 AND type = 'CHECKIN' ORDER BY created_at DESC LIMIT 400")
    .bind(userId)
    .all<{ day: string }>();
  return r.results.map((x) => x.day);
}

export async function walletView(db: D1Database, userId: string, now: number) {
  const totals = await db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS balance,
              COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0) AS totalEarned,
              COALESCE(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END), 0) AS totalSpent
       FROM wallet_transactions WHERE user_id = ?1`,
    )
    .bind(userId)
    .first<{ balance: number; totalEarned: number; totalSpent: number }>();

  let transactions: Record<string, unknown>[] = [];
  try {
    const recent = await db
      .prepare(
        `SELECT id, amount, type, balance_before AS balanceBefore, balance_after AS balanceAfter,
                reference_id AS referenceId, created_at AS createdAt
         FROM wallet_transactions WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 40`,
      )
      .bind(userId)
      .all<Record<string, unknown>>();
    transactions = recent.results;
  } catch {
    const recent = await db
      .prepare('SELECT id, amount, type, reference_id AS referenceId, created_at AS createdAt FROM wallet_transactions WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 40')
      .bind(userId)
      .all<Record<string, unknown>>();
    transactions = recent.results;
  }

  const days = await checkinDays(db, userId);
  const claimed = days.includes(vnDay(now));
  const streak = streakOf(days, now);
  return {
    balance: totals?.balance ?? 0,
    totalEarned: totals?.totalEarned ?? 0,
    totalSpent: totals?.totalSpent ?? 0,
    transactions,
    checkin: { today: vnDay(now), claimed, streak, nextReward: rewardFor(streak + 1) },
  };
}

/** Returns the coins granted: 0 when today was already claimed (the unique key makes concurrent requests safe). */
export async function claimCheckin(db: D1Database, userId: string, now: number): Promise<number> {
  const today = vnDay(now);
  const before = (await checkinDays(db, userId)).filter((d) => d !== today);
  const reward = rewardFor(streakOf(before, now) + 1);
  return (await grant(db, userId, reward, 'CHECKIN', today, `checkin:${userId}:${today}`, now)) ? reward : 0;
}

/** The only way coins are written. False when this idempotency key was already paid. Records atomic balance_before / balance_after. */
export async function grant(db: D1Database, userId: string, amount: number, type: string, referenceId: string, key: string, now: number): Promise<boolean> {
  if (!Number.isInteger(amount) || amount === 0) return false;
  const id = crypto.randomUUID();
  try {
    const r = await db
      .prepare(
        `INSERT INTO wallet_transactions (id, user_id, amount, type, balance_before, balance_after, reference_id, idempotency_key, created_at)
         VALUES (
           ?1, ?2, ?3, ?4,
           (SELECT COALESCE(SUM(amount), 0) FROM wallet_transactions WHERE user_id = ?2),
           (SELECT COALESCE(SUM(amount), 0) FROM wallet_transactions WHERE user_id = ?2) + ?3,
           ?5, ?6, ?7
         ) ON CONFLICT(idempotency_key) DO NOTHING`,
      )
      .bind(id, userId, amount, type, referenceId, key, now)
      .run();
    return r.meta.changes > 0;
  } catch (e) {
    if (!/no column named balance_before/i.test(String(e))) throw e;
    const r = await db
      .prepare(
        `INSERT INTO wallet_transactions (id, user_id, amount, type, reference_id, idempotency_key, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT(idempotency_key) DO NOTHING`,
      )
      .bind(id, userId, amount, type, referenceId, key, now)
      .run();
    return r.meta.changes > 0;
  }
}
