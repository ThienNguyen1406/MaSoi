/**
 * Daily missions, weekly missions, achievements, and player Level/XP.
 * Progress is derived server-side from finished matches, check-ins, friendships, invitations, and tournaments.
 * "claimed" is the wallet transaction itself (idempotency_key), so duplicate claims are impossible.
 */
import { fail } from './http';
import { safeNotify } from './notifications';
import { recordActivity } from './social/activity';
import { checkinDays, grant, vnDay, vnWeek } from './wallet';

interface Match {
  outcome: string | null;
  gameCode: string;
  finishedAt: number;
  withFriend?: number;
}

interface Stats {
  today: Match[];
  thisWeek: Match[];
  all: Match[];
  checkinRun: number;
  totalCheckins: number;
  invitesToday: number;
  friendCount: number;
  tournamentsThisWeek: number;
  tournamentsWon: number;
}

type Scope = 'daily' | 'weekly' | 'achievement';

interface Def {
  code: string;
  scope: Scope;
  title: string;
  description: string;
  icon: string;
  reward: number;
  goal: number;
  daily?: boolean;
  progress: (s: Stats) => number;
}

const wins = (m: Match[]) => m.filter((x) => x.outcome === 'WIN');
const distinctGames = (m: Match[]) => new Set(m.map((x) => x.gameCode)).size;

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
  // Daily missions (existing rewards preserved!)
  { code: 'daily_play1', scope: 'daily', daily: true, icon: '🎮', title: 'Chơi 1 ván', description: 'Hoàn thành 1 ván đấu bất kỳ hôm nay', reward: 50, goal: 1, progress: (s) => s.today.length },
  { code: 'daily_win1', scope: 'daily', daily: true, icon: '🏆', title: 'Thắng 1 ván', description: 'Giành chiến thắng ít nhất 1 ván hôm nay', reward: 100, goal: 1, progress: (s) => wins(s.today).length },
  { code: 'daily_play3', scope: 'daily', daily: true, icon: '🔥', title: 'Chơi 3 ván', description: 'Hoàn thành 3 ván đấu trong ngày', reward: 100, goal: 3, progress: (s) => s.today.length },
  { code: 'daily_games2', scope: 'daily', daily: true, icon: '🎲', title: 'Khám phá 2 trò chơi', description: 'Chơi 2 tựa game khác nhau trong hôm nay', reward: 80, goal: 2, progress: (s) => distinctGames(s.today) },
  { code: 'daily_invite1', scope: 'daily', daily: true, icon: '📨', title: 'Rủ bạn cùng chơi', description: 'Gửi 1 lời mời vào phòng hoặc mời chơi game', reward: 60, goal: 1, progress: (s) => s.invitesToday },

  // Weekly missions
  { code: 'weekly_play10', scope: 'weekly', icon: '⚡', title: 'Chơi 10 ván tuần này', description: 'Hoàn thành 10 ván đấu trong tuần', reward: 250, goal: 10, progress: (s) => s.thisWeek.length },
  { code: 'weekly_win5', scope: 'weekly', icon: '👑', title: 'Thắng 5 ván tuần này', description: 'Giành 5 chiến thắng trong tuần', reward: 350, goal: 5, progress: (s) => wins(s.thisWeek).length },
  { code: 'weekly_friend_match', scope: 'weekly', icon: '🤝', title: 'Chơi cùng bạn bè', description: 'Hoàn thành 1 ván đấu cùng người trong danh sách bạn bè', reward: 200, goal: 1, progress: (s) => s.thisWeek.filter((m) => m.withFriend).length },
  { code: 'weekly_tournament', scope: 'weekly', icon: '🏅', title: 'Tham gia giải đấu', description: 'Đăng ký tham gia 1 giải đấu trong tuần', reward: 250, goal: 1, progress: (s) => s.tournamentsThisWeek },

  // Achievements (existing rewards preserved!)
  { code: 'first_match', scope: 'achievement', icon: '🌟', title: 'Ván đầu tiên', description: 'Hoàn thành ván đấu multiplayer đầu tiên', reward: 50, goal: 1, progress: (s) => s.all.length },
  { code: 'first_win', scope: 'achievement', icon: '🥇', title: 'Chiến thắng đầu tiên', description: 'Giành chiến thắng đầu tiên trên Cổng Game', reward: 100, goal: 1, progress: (s) => wins(s.all).length },
  { code: 'matches10', scope: 'achievement', icon: '🎯', title: 'Chơi 10 ván', description: 'Tích lũy 10 ván đấu hoàn chỉnh', reward: 200, goal: 10, progress: (s) => s.all.length },
  { code: 'matches100', scope: 'achievement', icon: '💎', title: 'Chơi 100 ván', description: 'Cột mốc 100 ván đấu đầy bản lĩnh', reward: 1000, goal: 100, progress: (s) => s.all.length },
  { code: 'winstreak3', scope: 'achievement', icon: '🔥', title: 'Thắng 3 ván liên tiếp', description: 'Lập chuỗi 3 chiến thắng không ngừng nghỉ', reward: 200, goal: 3, progress: (s) => longestRun(s.all, () => true, (m) => m.outcome === 'WIN') },
  { code: 'checkin7', scope: 'achievement', icon: '📅', title: 'Điểm danh 7 ngày liền', description: 'Giữ chuỗi điểm danh 7 ngày liên tiếp', reward: 200, goal: 7, progress: (s) => s.checkinRun },
  {
    code: 'master10', scope: 'achievement', icon: '🏆', title: 'Thắng 10 ván cùng một game', description: 'Thành thạo 1 tựa game với 10 trận thắng', reward: 300, goal: 10,
    progress: (s) => Math.max(0, ...wins(s.all).map((m) => wins(s.all).filter((x) => x.gameCode === m.gameCode).length)),
  },
  { code: 'social_player', scope: 'achievement', icon: '👥', title: 'Người chơi hòa đồng', description: 'Kết bạn với ít nhất 3 người chơi khác', reward: 150, goal: 3, progress: (s) => s.friendCount },
  { code: 'tournament_champ', scope: 'achievement', icon: '👑', title: 'Nhà vô địch giải đấu', description: 'Vô địch một giải đấu cộng đồng hoặc bạn bè', reward: 500, goal: 1, progress: (s) => s.tournamentsWon },
];

const keyOf = (d: Def, userId: string, now: number) =>
  d.scope === 'daily'
    ? `mission:${userId}:${vnDay(now)}:${d.code}`
    : d.scope === 'weekly'
      ? `weekly:${userId}:${vnWeek(now)}:${d.code}`
      : `achievement:${userId}:${d.code}`;

export function levelFromXp(xp: number) {
  let level = 1;
  let need = 100;
  let remaining = Math.max(0, Math.floor(xp));
  while (remaining >= need) {
    remaining -= need;
    level++;
    need = 100 + (level - 1) * 60;
  }
  return {
    level,
    xp: Math.max(0, Math.floor(xp)),
    currentLevelXp: remaining,
    nextLevelXp: need,
    progressPct: Math.min(100, Math.round((remaining / need) * 100)),
  };
}

async function safeScalar(db: D1Database, sql: string, ...args: unknown[]): Promise<number> {
  try {
    const r = await db.prepare(sql).bind(...args).first<{ n: number }>();
    return r?.n ?? 0;
  } catch {
    return 0;
  }
}

async function stats(db: D1Database, userId: string, now: number): Promise<Stats> {
  const todayStr = vnDay(now);
  const weekStr = vnWeek(now);
  const weekStartMs = Date.parse(`${weekStr}T00:00:00+07:00`);
  const dayStartMs = Date.parse(`${todayStr}T00:00:00+07:00`);

  let matchRows: Match[] = [];
  try {
    const r = await db
      .prepare(
        `SELECT mp.outcome, m.game_code AS gameCode, m.finished_at AS finishedAt,
                EXISTS (
                  SELECT 1 FROM match_players o
                  JOIN friendships f ON f.status = 'ACCEPTED'
                    AND ((f.user_a = ?1 AND f.user_b = o.user_id) OR (f.user_b = ?1 AND f.user_a = o.user_id))
                  WHERE o.match_id = m.id AND o.user_id <> ?1
                ) AS withFriend
         FROM match_players mp JOIN matches m ON m.id = mp.match_id
         WHERE mp.user_id = ?1 AND m.status = 'FINISHED'
           AND EXISTS (SELECT 1 FROM match_players o WHERE o.match_id = m.id AND o.user_id <> mp.user_id)
         ORDER BY m.finished_at`,
      )
      .bind(userId)
      .all<Match>();
    matchRows = r.results;
  } catch {
    const r = await db
      .prepare(
        `SELECT mp.outcome, m.game_code AS gameCode, m.finished_at AS finishedAt
         FROM match_players mp JOIN matches m ON m.id = mp.match_id
         WHERE mp.user_id = ?1 AND m.status = 'FINISHED'
           AND EXISTS (SELECT 1 FROM match_players o WHERE o.match_id = m.id AND o.user_id <> mp.user_id)
         ORDER BY m.finished_at`,
      )
      .bind(userId)
      .all<Match>();
    matchRows = r.results;
  }

  const [days, invitesToday, friendCount, tournamentsThisWeek, tournamentsWon] = await Promise.all([
    checkinDays(db, userId),
    safeScalar(db, 'SELECT COUNT(*) AS n FROM invitations WHERE sender_id = ?1 AND created_at >= ?2', userId, dayStartMs),
    safeScalar(db, "SELECT COUNT(*) AS n FROM friendships WHERE (user_a = ?1 OR user_b = ?1) AND status = 'ACCEPTED'", userId),
    safeScalar(db, 'SELECT COUNT(*) AS n FROM tournament_participants WHERE user_id = ?1 AND joined_at >= ?2', userId, weekStartMs),
    safeScalar(db, "SELECT COUNT(*) AS n FROM tournaments WHERE winner_user_id = ?1 AND status = 'FINISHED'", userId),
  ]);

  const sortedDays = days.sort();
  return {
    all: matchRows,
    today: matchRows.filter((m) => vnDay(m.finishedAt) === todayStr),
    thisWeek: matchRows.filter((m) => m.finishedAt >= weekStartMs),
    checkinRun: longestRun(sortedDays, (prev, d) => !!prev && Date.parse(d) - Date.parse(prev) === 86_400_000, () => true),
    totalCheckins: sortedDays.length,
    invitesToday,
    friendCount,
    tournamentsThisWeek,
    tournamentsWon,
  };
}

export async function getUserLevel(db: D1Database, userId: string, now: number) {
  const s = await stats(db, userId, now);
  const totalWins = wins(s.all).length;
  const achUnlocked = REWARDS.filter((r) => r.scope === 'achievement' && r.progress(s) >= r.goal).length;
  const xp = s.all.length * 25 + totalWins * 35 + s.totalCheckins * 15 + achUnlocked * 100;
  return levelFromXp(xp);
}

export async function rewardsView(db: D1Database, userId: string, now: number) {
  const s = await stats(db, userId, now);
  const paid = await db
    .prepare("SELECT idempotency_key AS k FROM wallet_transactions WHERE user_id = ?1 AND type IN ('MISSION', 'ACHIEVEMENT')")
    .bind(userId)
    .all<{ k: string }>();
  const keys = new Set(paid.results.map((x) => x.k));
  const items = REWARDS.map((d) => ({
    code: d.code,
    scope: d.scope,
    icon: d.icon,
    title: d.title,
    description: d.description,
    reward: d.reward,
    goal: d.goal,
    daily: d.scope === 'daily',
    progress: Math.min(d.progress(s), d.goal),
    claimed: keys.has(keyOf(d, userId, now)),
  }));
  const totalWins = wins(s.all).length;
  const achUnlocked = items.filter((x) => x.scope === 'achievement' && x.progress >= x.goal).length;
  const level = levelFromXp(s.all.length * 25 + totalWins * 35 + s.totalCheckins * 15 + achUnlocked * 100);
  return {
    level,
    missions: items.filter((x) => x.scope === 'daily'),
    weeklyMissions: items.filter((x) => x.scope === 'weekly'),
    achievements: items.filter((x) => x.scope === 'achievement'),
  };
}

/** Returns the coins granted (0 when already claimed); the server re-checks progress itself. */
export async function claimReward(db: D1Database, userId: string, code: string, now: number): Promise<number> {
  const d = REWARDS.find((x) => x.code === code) ?? fail(404, 'REWARD_NOT_FOUND', 'Không có phần thưởng này');
  if (d.progress(await stats(db, userId, now)) < d.goal) fail(409, 'NOT_COMPLETED', 'Bạn chưa hoàn thành');
  const txType = d.scope === 'achievement' ? 'ACHIEVEMENT' : 'MISSION';
  const paid = await grant(db, userId, d.reward, txType, d.code, keyOf(d, userId, now), now);
  if (paid) {
    await safeNotify(
      db,
      {
        userId,
        type: d.scope === 'achievement' ? 'ACHIEVEMENT' : 'REWARD_RECEIVED',
        title: d.scope === 'achievement' ? `Mở khóa thành tựu: ${d.title}` : `Nhận thưởng: ${d.title}`,
        body: `Bạn đã nhận +${d.reward} xu vào ví`,
        deepLink: '/missions/',
        payload: { dedupeKey: `reward:${keyOf(d, userId, now)}`, code: d.code, reward: d.reward },
      },
      now,
    );
    await recordActivity(
      db,
      {
        actorUserId: userId,
        eventType: d.scope === 'achievement' ? 'ACHIEVEMENT_UNLOCKED' : 'MISSION_COMPLETED',
        visibility: d.scope === 'achievement' ? 'PUBLIC' : 'FRIENDS',
        targetUrl: '/missions/',
        metadata: { code: d.code, title: d.title, reward: d.reward, icon: d.icon },
      },
      now,
    );
  }
  return paid ? d.reward : 0;
}
