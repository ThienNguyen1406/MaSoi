export type LeaderboardScope = 'global' | 'friends';
export type LeaderboardPeriod = 'alltime' | 'weekly' | 'monthly';

export interface ScoringStrategy {
  label: string;
  metricKey: 'rating' | 'points' | 'wins' | 'winRate';
  usesElo: boolean;
}

const ELO_GAMES = new Set(['chess', 'chinesechess', 'go9', 'caro']);
const POINTS_GAMES = new Set(['flightchess', 'uno', 'tienlen', 'monopoly', 'phom', 'maubinh']);

export function strategyFor(gameCode: string): ScoringStrategy {
  if (ELO_GAMES.has(gameCode)) return { label: 'ELO', metricKey: 'rating', usesElo: true };
  if (POINTS_GAMES.has(gameCode)) return { label: 'Điểm mùa', metricKey: 'points', usesElo: false };
  return { label: 'Chiến thắng', metricKey: 'wins', usesElo: false };
}

/** Standard Elo update (K=32, base 1200) for 2-player head-to-head outcomes. */
export function computeEloPair(ratingA: number, ratingB: number, scoreA: 0 | 0.5 | 1, k = 32): [number, number] {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  const expectedB = 1 - expectedA;
  const nextA = Math.max(100, Math.round(ratingA + k * (scoreA - expectedA)));
  const nextB = Math.max(100, Math.round(ratingB + k * (1 - scoreA - expectedB)));
  return [nextA, nextB];
}

export async function queryLeaderboard(
  db: D1Database,
  opts: { gameCode: string; scope: LeaderboardScope; period: LeaderboardPeriod; viewerId: string | null; now: number; limit?: number },
) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
  const strat = strategyFor(opts.gameCode);

  const friendsJoin =
    opts.scope === 'friends' && opts.viewerId
      ? `AND (
           u.id = ?2
           OR EXISTS (
             SELECT 1 FROM friendships f
             WHERE f.status = 'ACCEPTED'
               AND ((f.user_a = ?2 AND f.user_b = u.id) OR (f.user_b = ?2 AND f.user_a = u.id))
           )
         )`
      : '';

  if (opts.period === 'alltime') {
    const orderBy =
      strat.metricKey === 'rating'
        ? 'COALESCE(s.rating, 1200) DESC, s.wins DESC, s.games_played DESC'
        : strat.metricKey === 'points'
          ? '(s.wins * 25 + s.draws * 8 + s.games_played * 3) DESC, s.wins DESC'
          : 's.wins DESC, (CAST(s.wins AS REAL) / MAX(1, s.games_played)) DESC, s.games_played DESC';

    const sql = `
      SELECT s.user_id AS userId, u.username, COALESCE(p.display_name, u.username) AS displayName,
             p.avatar_key AS avatarKey, s.games_played AS gamesPlayed, s.wins, s.losses, s.draws,
             COALESCE(s.rating, 1200) AS rating,
             (s.wins * 25 + s.draws * 8 + s.games_played * 3) AS points
      FROM user_statistics s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN user_profiles p ON p.user_id = s.user_id
      WHERE s.game_code = ?1 AND u.account_type = 'REGISTERED' AND u.deleted_at IS NULL
        ${friendsJoin}
      ORDER BY ${orderBy}
      LIMIT ${opts.scope === 'friends' && opts.viewerId ? '?3' : '?2'}
    `;
    const r =
      opts.scope === 'friends' && opts.viewerId
        ? await db.prepare(sql).bind(opts.gameCode, opts.viewerId, limit).all<Record<string, unknown>>()
        : await db.prepare(sql).bind(opts.gameCode, limit).all<Record<string, unknown>>();

    return {
      gameCode: opts.gameCode,
      scope: opts.scope,
      period: opts.period,
      strategy: strat,
      items: r.results.map((row, idx) => {
        const played = Number(row.gamesPlayed ?? 0);
        const w = Number(row.wins ?? 0);
        return {
          rank: idx + 1,
          ...row,
          winRate: played > 0 ? Math.round((w / played) * 100) : 0,
        };
      }),
    };
  }

  // Weekly / Monthly computed directly from authoritative finished matches
  const since = opts.now - (opts.period === 'weekly' ? 7 : 30) * 86_400_000;
  const friendsFilter =
    opts.scope === 'friends' && opts.viewerId
      ? `AND (
           u.id = ?3
           OR EXISTS (
             SELECT 1 FROM friendships f
             WHERE f.status = 'ACCEPTED'
               AND ((f.user_a = ?3 AND f.user_b = u.id) OR (f.user_b = ?3 AND f.user_a = u.id))
           )
         )`
      : '';

  const sql = `
    SELECT mp.user_id AS userId, u.username, COALESCE(p.display_name, u.username) AS displayName,
           p.avatar_key AS avatarKey,
           COUNT(*) AS gamesPlayed,
           SUM(CASE WHEN mp.outcome = 'WIN' THEN 1 ELSE 0 END) AS wins,
           SUM(CASE WHEN mp.outcome = 'LOSS' THEN 1 ELSE 0 END) AS losses,
           SUM(CASE WHEN mp.outcome = 'DRAW' THEN 1 ELSE 0 END) AS draws,
           COALESCE(us.rating, 1200) AS rating,
           (SUM(CASE WHEN mp.outcome = 'WIN' THEN 25 WHEN mp.outcome = 'DRAW' THEN 8 ELSE 0 END) + COUNT(*) * 3) AS points
    FROM match_players mp
    JOIN matches m ON m.id = mp.match_id
    JOIN users u ON u.id = mp.user_id
    LEFT JOIN user_profiles p ON p.user_id = u.id
    LEFT JOIN user_statistics us ON us.user_id = u.id AND us.game_code = m.game_code
    WHERE m.game_code = ?1 AND m.status = 'FINISHED' AND m.finished_at >= ?2
      AND u.account_type = 'REGISTERED' AND u.deleted_at IS NULL
      AND EXISTS (SELECT 1 FROM match_players o WHERE o.match_id = m.id AND o.user_id <> mp.user_id)
      ${friendsFilter}
    GROUP BY mp.user_id
    ORDER BY points DESC, wins DESC, gamesPlayed DESC
    LIMIT ${opts.scope === 'friends' && opts.viewerId ? '?4' : '?3'}
  `;
  const r =
    opts.scope === 'friends' && opts.viewerId
      ? await db.prepare(sql).bind(opts.gameCode, since, opts.viewerId, limit).all<Record<string, unknown>>()
      : await db.prepare(sql).bind(opts.gameCode, since, limit).all<Record<string, unknown>>();

  return {
    gameCode: opts.gameCode,
    scope: opts.scope,
    period: opts.period,
    strategy: strat,
    items: r.results.map((row, idx) => {
      const played = Number(row.gamesPlayed ?? 0);
      const w = Number(row.wins ?? 0);
      return {
        rank: idx + 1,
        ...row,
        winRate: played > 0 ? Math.round((w / played) * 100) : 0,
      };
    }),
  };
}
