import { requireUser } from '../lib/auth';
import * as db from '../lib/db';
import { fail, newId } from '../lib/http';
import { cached, page, parseCursor, route } from './core';
import { reportBody } from './schemas';

export const socialRoutes = [
  route('GET', '/features', { auth: 'none' }, async (c) => ({
    guestEnabled: c.env.GUEST_ENABLED !== '0',
  })),

  route('GET', '/games', { auth: 'none' }, async (c) => {
    const rows = await db.listGames(c.env.DB);
    return cached({ items: rows.results.map(({ enabled: _e, ...g }) => g) }, 300, 600);
  }),

  route('GET', '/games/:code', { auth: 'none' }, async (c) => {
    const game = await db.getGame(c.env.DB, c.params.code!);
    if (!game?.enabled) fail(404, 'GAME_NOT_FOUND', 'Không tìm thấy trò chơi');
    const { enabled: _e, ...g } = game!;
    return cached({ game: g }, 300, 600);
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

  route('GET', '/users/:id/profile', { auth: 'none' }, async (c) => ({
    profile: (await db.getProfile(c.env.DB, c.params.id!)) ?? fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng'),
  })),

  route('GET', '/users/:id/statistics', { auth: 'none' }, async (c) => ({ items: (await db.getStatistics(c.env.DB, c.params.id!)).results })),

  route('GET', '/leaderboard', { auth: 'none' }, async (c) => {
    const gameCode = c.url.searchParams.get('gameCode') ?? '';
    if (!(await db.getGame(c.env.DB, gameCode))) fail(400, 'GAME_NOT_FOUND', 'Thiếu hoặc sai gameCode');
    return cached({ gameCode, items: (await db.leaderboard(c.env.DB, gameCode)).results });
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
