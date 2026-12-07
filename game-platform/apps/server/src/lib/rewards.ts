/**
 * Daily missions and achievements. Progress is derived from finished matches and check-ins, and "claimed" is the
 * wallet transaction itself, so there is no second copy of either to drift. Only matches with 2+ players count.
 */
import { fail } from './http';
import { checkinDays, grant, vnDay } from './wallet';

interface Match { outcome: string | null; gameCode: string; finishedAt: number }
interface Stats { today: Match[]; all: Match[]; checkinRun: number }
interface Def { code: string; title: string; reward: number; goal: number; daily?: boolean; progress: (s: Stats) => number }

const wins = (m: Match[]) => m.filter((x) => x.outcome === 'WIN');

function longestRun<T>(items: T[], continues: (prev: T | undefined, cur: T) => boolean, counts: (x: T) => boolean): number {
  let best = 0, run = 0, prev: T | undefined;
  for (const x of items) {
    run = !counts(x) ? 0 : continues(prev, x) ? run + 1 : 1;
    best = Math.max(best, run);
    prev = x;
  }
  return best;
}

export const REWARDS: Def[] = [
  { code: 'daily_play1', daily: true, title: 'Chơi 1 ván', reward: 50, goal: 1, progress: (s) => s.today.length },
  { code: 'daily_win1', daily: true, title: 'Thắng 1 ván', reward: 100, goal: 1, progress: (s) => wins(s.today).length },
  { code: 'daily_play3', daily: true, title: 'Chơi 3 ván', reward: 100, goal: 3, progress: (s) => s.today.length },
  { code: 'first_match', title: 'Ván đầu tiên', reward: 50, goal: 1, progress: (s) => s.all.length },
  { code: 'first_win', title: 'Chiến thắng đầu tiên', reward: 100, goal: 1, progress: (s) => wins(s.all).length },
  { code: 'matches10', title: 'Chơi 10 ván', reward: 200, goal: 10, progress: (s) => s.all.length },
  { code: 'matches100', title: 'Chơi 100 ván', reward: 1000, goal: 100, progress: (s) => s.all.length },
  { code: 'winstreak3', title: 'Thắng 3 ván liên tiếp', reward: 200, goal: 3, progress: (s) => longestRun(s.all, () => true, (m) => m.outcome === 'WIN') },
  { code: 'checkin7', title: 'Điểm danh 7 ngày liền', reward: 200, goal: 7, progress: (s) => s.checkinRun },
  {
    code: 'master10', title: 'Thắng 10 ván cùng một game', reward: 300, goal: 10,
    progress: (s) => Math.max(0, ...wins(s.all).map((m) => wins(s.all).filter((x) => x.gameCode === m.gameCode).length)),
  },
];

const keyOf = (d: Def, userId: string, now: number) => (d.daily ? `mission:${userId}:${vnDay(now)}:${d.code}` : `achievement:${userId}:${d.code}`);

async function stats(db: D1Database, userId: string, now: number): Promise<Stats> {
  // shortcut: reads the user's whole match history, move to counters if someone reaches thousands of matches.
  const r = await db
    .prepare(
      `SELECT mp.outcome, m.game_code AS gameCode, m.finished_at AS finishedAt FROM match_players mp JOIN matches m ON m.id = mp.match_id
       WHERE mp.user_id = ?1 AND m.status = 'FINISHED'
         AND EXISTS (SELECT 1 FROM match_players o WHERE o.match_id = m.id AND o.user_id <> mp.user_id)
       ORDER BY m.finished_at`,
    )
    .bind(userId)
    .all<Match>();
  const days = (await checkinDays(db, userId)).sort();
  return {
    all: r.results,
    today: r.results.filter((m) => vnDay(m.finishedAt) === vnDay(now)),
    checkinRun: longestRun(days, (prev, d) => !!prev && Date.parse(d) - Date.parse(prev) === 86_400_000, () => true),
  };
}

export async function rewardsView(db: D1Database, userId: string, now: number) {
  const s = await stats(db, userId, now);
  const paid = await db.prepare("SELECT idempotency_key AS k FROM wallet_transactions WHERE user_id = ?1 AND type IN ('MISSION', 'ACHIEVEMENT')").bind(userId).all<{ k: string }>();
  const keys = new Set(paid.results.map((x) => x.k));
  const items = REWARDS.map((d) => ({
    code: d.code, title: d.title, reward: d.reward, goal: d.goal, daily: !!d.daily,
    progress: Math.min(d.progress(s), d.goal), claimed: keys.has(keyOf(d, userId, now)),
  }));
  return { missions: items.filter((x) => x.daily), achievements: items.filter((x) => !x.daily) };
}

/** Returns the coins granted (0 when already claimed); the server re-checks progress itself. */
export async function claimReward(db: D1Database, userId: string, code: string, now: number): Promise<number> {
  const d = REWARDS.find((x) => x.code === code) ?? fail(404, 'REWARD_NOT_FOUND', 'Không có phần thưởng này');
  if (d.progress(await stats(db, userId, now)) < d.goal) fail(409, 'NOT_COMPLETED', 'Bạn chưa hoàn thành');
  const paid = await grant(db, userId, d.reward, d.daily ? 'MISSION' : 'ACHIEVEMENT', d.code, keyOf(d, userId, now), now);
  return paid ? d.reward : 0;
}
