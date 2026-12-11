import { requireUser } from '../lib/auth';
import { listCatalogGames } from '../lib/catalog';
import { queryLeaderboard, type LeaderboardPeriod, type LeaderboardScope } from '../lib/competition/leaderboard';
import * as db from '../lib/db';
import { areFriends, getRelationship } from '../lib/friends';
import { fail, newId } from '../lib/http';
import { getUserLevel } from '../lib/rewards';
import { blockedPair } from '../lib/social/blocks';
import { getUserSettings } from '../lib/user-settings';
import { cached, page, parseCursor, route } from './core';
import { reportBody } from './schemas';

async function buildPublicProfile(database: D1Database, targetId: string, viewerId: string | null, now: number) {
  const profile = (await db.getProfile(database, targetId)) as Record<string, unknown> | null;
  if (!profile) fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');

  if (viewerId && viewerId !== targetId && (await blockedPair(database, viewerId, targetId))) {
    fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');
  }

  const settings = await getUserSettings(database, targetId);
  const isSelf = viewerId === targetId;
  const isFriend = viewerId ? await areFriends(database, viewerId, targetId) : false;
  const relationship = viewerId && !isSelf ? await getRelationship(database, viewerId, targetId) : 'NONE';

  if (!isSelf && settings.profileVisibility === 'PRIVATE') {
    return {
      profile: {
        id: profile!.id,
        username: profile!.username,
        displayName: profile!.displayName,
        avatarKey: profile!.avatarKey,
        isPrivate: true,
      },
      relationship,
      level: null,
      statistics: [],
    };
  }
  if (!isSelf && settings.profileVisibility === 'FRIENDS' && !isFriend) {
    return {
      profile: {
        id: profile!.id,
        username: profile!.username,
        displayName: profile!.displayName,
        avatarKey: profile!.avatarKey,
        isPrivate: true,
      },
      relationship,
      level: null,
      statistics: [],
    };
  }

  const [stats, level] = await Promise.all([
    db.getStatistics(database, targetId),
    getUserLevel(database, targetId, now).catch(() => ({ level: 1, xp: 0, currentLevelXp: 0, nextLevelXp: 100, progressPct: 0 })),
  ]);

  return {
    profile: { ...profile, isPrivate: false },
    relationship,
    level,
    statistics: stats.results,
  };
}

export const socialRoutes = [
  route('GET', '/features', { auth: 'none' }, async (c) => ({
    guestEnabled: c.env.GUEST_ENABLED !== '0',
  })),

  route('GET', '/games', { auth: 'optional' }, async (c) => {
    const items = await listCatalogGames(c.env.DB, c.user?.id ?? null, c.now);
    return c.user ? { items } : cached({ items }, 120, 300);
  }),

  route('GET', '/games/:code', { auth: 'optional' }, async (c) => {
    const all = await listCatalogGames(c.env.DB, c.user?.id ?? null, c.now);
    const game = all.find((g) => g.code === c.params.code!);
    if (!game) fail(404, 'GAME_NOT_FOUND', 'Không tìm thấy trò chơi');
    return c.user ? { game } : cached({ game }, 120, 300);
  }),

  route('GET', '/matches/history', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    const rows = await db.listMyMatches(c.env.DB, u.id, parseCursor(c.url.searchParams.get('cursor')), 21);
    return page(rows.results, 20, 'createdAt', 'matchId');
  }),

  route('GET', '/matches/:matchId', { auth: 'optional' }, async (c) => {
    const m = await db.getMatch(c.env.DB, c.params.matchId!);
    const players = m ? (await db.getMatchPlayers(c.env.DB, c.params.matchId!)).results : [];
    // Unfinished matches are visible only to their players (hide that they exist from everyone else).
    if (!m || (m.finishedAt == null && !players.some((p) => p.userId === c.user?.id))) fail(404, 'MATCH_NOT_FOUND', 'Không tìm thấy ván đấu');
    const { resultJson, ...match } = m!;
    let result: unknown = null;
    try {
      result = resultJson ? JSON.parse(resultJson) : null;
    } catch {
      /* corrupt result: show the match without it */
    }
    return { match: { ...match, result }, players };
  }),

  route('GET', '/users/by-username/:username', { auth: 'optional' }, async (c) => {
    const row = await c.env.DB
      .prepare('SELECT id FROM users WHERE username = ?1 AND deleted_at IS NULL LIMIT 1')
      .bind(c.params.username!)
      .first<{ id: string }>();
    if (!row) fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');
    return buildPublicProfile(c.env.DB, row!.id, c.user?.id ?? null, c.now);
  }),

  route('GET', '/users/:id/profile', { auth: 'optional' }, async (c) => {
    return buildPublicProfile(c.env.DB, c.params.id!, c.user?.id ?? null, c.now);
  }),

  route('GET', '/users/:id/statistics', { auth: 'none' }, async (c) => ({ items: (await db.getStatistics(c.env.DB, c.params.id!)).results })),

  route('GET', '/leaderboard', { auth: 'optional' }, async (c) => {
    const gameCode = c.url.searchParams.get('gameCode') ?? '';
    if (!(await db.getGame(c.env.DB, gameCode))) fail(400, 'GAME_NOT_FOUND', 'Thiếu hoặc sai gameCode');
    const scopeRaw = c.url.searchParams.get('scope');
    const periodRaw = c.url.searchParams.get('period');
    const scope: LeaderboardScope = scopeRaw === 'friends' && c.user ? 'friends' : 'global';
    const period: LeaderboardPeriod = periodRaw === 'weekly' || periodRaw === 'monthly' ? periodRaw : 'alltime';
    const data = await queryLeaderboard(c.env.DB, { gameCode, scope, period, viewerId: c.user?.id ?? null, now: c.now });
    return scope === 'global' && period === 'alltime' ? cached(data, 60, 180) : data;
  }),

  route('POST', '/reports', { auth: 'user', body: reportBody }, async (c) => {
    const u = requireUser(c.user);
    const id = newId('rp_');
    try {
      await db.insertReport(c.env.DB, { id, reporterId: u.id, ...c.body }, c.now);
    } catch (e) {
      if (/FOREIGN KEY/i.test(String(e))) fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người bị báo cáo');
      throw e;
    }
    return { id, status: 'OPEN' };
  }),
];
