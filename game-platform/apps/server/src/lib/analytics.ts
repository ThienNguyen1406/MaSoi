import { newId } from './http';
import { vnDay } from './wallet';

export const ALLOWED_ANALYTICS_EVENTS = new Set([
  'game_opened',
  'game_loaded',
  'game_started',
  'match_completed',
  'match_abandoned',
  'invite_sent',
  'invite_accepted',
  'share_clicked',
  'reward_claimed',
  'page_view',
]);

export async function recordAnalyticsEvent(
  db: D1Database,
  ev: { eventType: string; userId?: string | null; gameCode?: string | null; roomId?: string | null; meta?: Record<string, unknown> },
  now: number,
): Promise<boolean> {
  if (!ALLOWED_ANALYTICS_EVENTS.has(ev.eventType)) return false;
  const safeMeta: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(ev.meta ?? {})) {
    if (k.length <= 32 && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) {
      safeMeta[k] = typeof v === 'string' ? v.slice(0, 80) : v;
    }
  }
  try {
    await db
      .prepare(
        `INSERT INTO analytics_events (id, event_type, user_id, game_code, room_id, day_bucket, meta_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
      )
      .bind(newId('an_'), ev.eventType, ev.userId ?? null, ev.gameCode ?? null, ev.roomId ?? null, vnDay(now), JSON.stringify(safeMeta), now)
      .run();
    return true;
  } catch {
    return false;
  }
}

export async function adminAnalyticsOverview(db: D1Database, now: number) {
  const dayMs = 86_400_000;
  const d1 = now - dayMs;
  const d7 = now - 7 * dayMs;
  const d30 = now - 30 * dayMs;
  const presenceCutoff = now - 135_000;

  const q = (sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args);
  const [counts, matchesPerGame, economy, inviteFunnel] = await Promise.all([
    db.batch<{ n: number }>([
      // 0: DAU (distinct users with session/match/analytics/presence in 24h)
      q('SELECT COUNT(DISTINCT user_id) AS n FROM user_sessions WHERE last_used_at >= ?1', d1),
      // 1: WAU
      q('SELECT COUNT(DISTINCT user_id) AS n FROM user_sessions WHERE last_used_at >= ?1', d7),
      // 2: MAU
      q('SELECT COUNT(DISTINCT user_id) AS n FROM user_sessions WHERE last_used_at >= ?1', d30),
      // 3: New users (7d)
      q("SELECT COUNT(*) AS n FROM users WHERE deleted_at IS NULL AND account_type = 'REGISTERED' AND created_at >= ?1", d7),
      // 4: Concurrent players (presence updated within 135s and not offline)
      q("SELECT COUNT(*) AS n FROM user_presence WHERE updated_at >= ?1 AND status <> 'OFFLINE'", presenceCutoff),
      // 5: Friendships accepted
      q("SELECT COUNT(*) AS n FROM friendships WHERE status = 'ACCEPTED'"),
      // 6: Total matches started
      q('SELECT COUNT(*) AS n FROM matches'),
      // 7: Total matches finished
      q("SELECT COUNT(*) AS n FROM matches WHERE status = 'FINISHED'"),
      // 8: Mission claims (7d)
      q("SELECT COUNT(*) AS n FROM wallet_transactions WHERE type IN ('MISSION', 'ACHIEVEMENT') AND created_at >= ?1", d7),
      // 9: Tournament participants
      q('SELECT COUNT(*) AS n FROM tournament_participants'),
      // 10: D1 retention numerator (registered 24-48h ago and active in last 24h)
      q(
        `SELECT COUNT(DISTINCT u.id) AS n FROM users u JOIN user_sessions s ON s.user_id = u.id
         WHERE u.created_at BETWEEN ?1 AND ?2 AND s.last_used_at >= ?2`,
        now - 2 * dayMs,
        d1,
      ),
      // 11: D1 retention cohort size
      q('SELECT COUNT(*) AS n FROM users WHERE created_at BETWEEN ?1 AND ?2', now - 2 * dayMs, d1),
      // 12: D7 retention numerator
      q(
        `SELECT COUNT(DISTINCT u.id) AS n FROM users u JOIN user_sessions s ON s.user_id = u.id
         WHERE u.created_at BETWEEN ?1 AND ?2 AND s.last_used_at >= ?3`,
        now - 8 * dayMs,
        now - 7 * dayMs,
        d1,
      ),
      // 13: D7 retention cohort size
      q('SELECT COUNT(*) AS n FROM users WHERE created_at BETWEEN ?1 AND ?2', now - 8 * dayMs, now - 7 * dayMs),
    ]),
    db
      .prepare(
        `SELECT game_code AS gameCode,
                COUNT(*) AS totalMatches,
                SUM(CASE WHEN status = 'FINISHED' THEN 1 ELSE 0 END) AS finishedMatches
         FROM matches GROUP BY game_code ORDER BY totalMatches DESC LIMIT 15`,
      )
      .all<{ gameCode: string; totalMatches: number; finishedMatches: number }>(),
    db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0) AS earned,
                COALESCE(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END), 0) AS spent
         FROM wallet_transactions`,
      )
      .first<{ earned: number; spent: number }>(),
    db
      .prepare(
        `SELECT COUNT(*) AS sent,
                SUM(CASE WHEN status = 'ACCEPTED' THEN 1 ELSE 0 END) AS accepted
         FROM invitations`,
      )
      .first<{ sent: number; accepted: number }>(),
  ]);

  const n = (i: number) => counts[i]?.results[0]?.n ?? 0;
  const totalMatches = n(6);
  const finishedMatches = n(7);
  const sentInvites = inviteFunnel?.sent ?? 0;
  const acceptedInvites = inviteFunnel?.accepted ?? 0;
  const d1Cohort = n(11);
  const d7Cohort = n(13);

  return {
    dau: n(0),
    wau: n(1),
    mau: n(2),
    newUsers7d: n(3),
    concurrentPlayers: n(4),
    friendships: n(5),
    matchCompletionRate: totalMatches > 0 ? Math.round((finishedMatches / totalMatches) * 100) : 100,
    invitationConversionRate: sentInvites > 0 ? Math.round((acceptedInvites / sentInvites) * 100) : 0,
    invitesSent: sentInvites,
    invitesAccepted: acceptedInvites,
    retentionD1: d1Cohort > 0 ? Math.round((n(10) / d1Cohort) * 100) : 0,
    retentionD7: d7Cohort > 0 ? Math.round((n(12) / d7Cohort) * 100) : 0,
    coinsEarned: economy?.earned ?? 0,
    coinsSpent: economy?.spent ?? 0,
    missionClaims7d: n(8),
    tournamentParticipants: n(9),
    matchesPerGame: matchesPerGame.results,
  };
}
