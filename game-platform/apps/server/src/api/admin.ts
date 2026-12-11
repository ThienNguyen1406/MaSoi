/** Admin routes: role re-checked from D1 on every request (router auth 'admin'); every mutation writes audit_logs. */
import { adminAnalyticsOverview } from '../lib/analytics';
import { requireAdmin } from '../lib/auth';
import * as db from '../lib/db';
import { ADMIN_RESET_TTL_MS, issueReset, mailReset } from '../lib/password-reset';
import { fail, newId } from '../lib/http';
import { page, parseCursor, route, validate } from './core';
import { callRoom, relay } from './rooms';
import { adminUserQuery, banBody, gamePatchBody, purgeGuestsBody, reportPatchBody, reportStatus } from './schemas';

const PAGE = 50;

export const adminRoutes = [
  route('GET', '/admin/reports', { auth: 'admin' }, async (c) => {
    const status = validate(reportStatus.optional(), c.url.searchParams.get('status') ?? undefined) ?? null;
    return { items: (await db.listReports(c.env.DB, status)).results };
  }),

  route('PATCH', '/admin/reports/:id', { auth: 'admin', body: reportPatchBody }, async (c) => {
    const a = requireAdmin(c.user);
    const [r] = await c.env.DB.batch([
      db.updateReportStatus(c.env.DB, c.params.id!, c.body.status, a.id, c.now),
      db.audit(c.env.DB, newId('al_'), a.id, 'report.update', 'report', c.params.id!, { status: c.body.status }, c.now),
    ]);
    if (!r?.meta.changes) fail(404, 'REPORT_NOT_FOUND', 'Không tìm thấy báo cáo'); // audit row of a no-op is harmless
    return { ok: true };
  }),

  route('POST', '/admin/users/:id/ban', { auth: 'admin', body: banBody }, async (c) => {
    const a = requireAdmin(c.user);
    const userId = c.params.id!;
    if (userId === a.id) fail(400, 'CANNOT_BAN_SELF', 'Không thể tự khóa chính mình');
    if (!(await db.findUserById(c.env.DB, userId))) fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');
    const endsAt = c.body.days ? c.now + c.body.days * 86_400_000 : null;
    const banId = newId('b_');
    await c.env.DB.batch([
      db.insertBan(c.env.DB, { id: banId, userId, reason: c.body.reason, endsAt, createdBy: a.id }, c.now),
      db.revokeUserSessions(c.env.DB, userId, c.now),
      db.audit(c.env.DB, newId('al_'), a.id, 'user.ban', 'user', userId, { banId, reason: c.body.reason, endsAt }, c.now),
    ]);
    return { ok: true, banId, endsAt };
  }),

  route('POST', '/admin/purge-guests', { auth: 'admin', body: purgeGuestsBody }, async (c) => {
    const a = requireAdmin(c.user);
    const count = await db.purgeGuestUsers(c.env.DB, c.now, c.body.expiredOnly);
    await db.audit(c.env.DB, newId('al_'), a.id, 'users.purge_guests', 'users', 'guest', { count, expiredOnly: c.body.expiredOnly }, c.now).run();
    return { ok: true, count };
  }),

  route('DELETE', '/admin/users/:id', { auth: 'admin' }, async (c) => {
    const a = requireAdmin(c.user);
    const userId = c.params.id!;
    if (userId === a.id) fail(400, 'CANNOT_DELETE_SELF', 'Không thể xóa chính mình');
    const u = (await db.findUserById(c.env.DB, userId)) ?? fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');
    if (u.role === 'ADMIN') fail(400, 'CANNOT_DELETE_ADMIN', 'Không thể xóa tài khoản quản trị');
    const [r] = await c.env.DB.batch([
      ...db.softDeleteUser(c.env.DB, userId, c.now),
      db.audit(c.env.DB, newId('al_'), a.id, 'user.delete', 'user', userId, { accountType: u.accountType }, c.now),
    ]);
    if (!r?.meta.changes) fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');
    return { ok: true };
  }),

  route('POST', '/admin/users/:id/unban', { auth: 'admin' }, async (c) => {
    const a = requireAdmin(c.user);
    const [r] = await c.env.DB.batch([
      db.endBans(c.env.DB, c.params.id!, c.now),
      db.audit(c.env.DB, newId('al_'), a.id, 'user.unban', 'user', c.params.id!, {}, c.now),
    ]);
    return { ok: true, liftedBans: r?.meta.changes ?? 0 };
  }),

  // Returns the link so the admin can pass it on by hand when the user has no email or mail is not configured.
  route('POST', '/admin/users/:id/password-reset', { auth: 'admin' }, async (c) => {
    const a = requireAdmin(c.user);
    const u = (await db.findUserContact(c.env.DB, c.params.id!)) ?? fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');
    if (u.accountType !== 'REGISTERED') fail(400, 'NOT_REGISTERED', 'Tài khoản khách không có mật khẩu');
    const link = await issueReset(c.env, u.id, a.id, ADMIN_RESET_TTL_MS, c.now);
    const emailed = u.email ? await mailReset(c.env, u.email, u.displayName, link, ADMIN_RESET_TTL_MS).catch(() => false) : false;
    await db.audit(c.env.DB, newId('al_'), a.id, 'user.password_reset', 'user', u.id, { emailed }, c.now).run();
    return { link, emailed, email: u.email, expiresAt: c.now + ADMIN_RESET_TTL_MS };
  }),

  route('DELETE', '/admin/users/:id/avatar', { auth: 'admin' }, async (c) => {
    const a = requireAdmin(c.user);
    const u = (await db.findUserById(c.env.DB, c.params.id!)) ?? fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');
    await c.env.DB.batch([
      db.setAvatarKey(c.env.DB, u.id, null, c.now),
      db.audit(c.env.DB, newId('al_'), a.id, 'user.avatar_remove', 'user', u.id, { avatarKey: u.avatarKey }, c.now),
      ...(u.avatarKey ? [db.deleteAvatarImage(c.env.DB, u.avatarKey)] : []),
    ]);
    return { ok: true };
  }),

  route('PATCH', '/admin/games/:code', { auth: 'admin', body: gamePatchBody }, async (c) => {
    const a = requireAdmin(c.user);
    const [r] = await c.env.DB.batch([
      db.setGameEnabled(c.env.DB, c.params.code!, c.body.enabled, c.now),
      db.audit(c.env.DB, newId('al_'), a.id, 'game.update', 'game', c.params.code!, { enabled: c.body.enabled }, c.now),
    ]);
    if (!r?.meta.changes) fail(404, 'GAME_NOT_FOUND', 'Không tìm thấy trò chơi');
    return { ok: true };
  }),

  route('GET', '/admin/games', { auth: 'admin' }, async (c) => ({ items: (await db.adminListGames(c.env.DB)).results })),

  route('GET', '/admin/users', { auth: 'admin' }, async (c) => {
    const q = validate(adminUserQuery, c.url.searchParams.get('q') ?? undefined) ?? null;
    const rows = await db.adminListUsers(c.env.DB, q, parseCursor(c.url.searchParams.get('cursor')), c.now, PAGE + 1);
    return page(rows.results.map((u) => ({ ...u, banned: Boolean(u.banned) })), PAGE, 'createdAt', 'id');
  }),

  route('GET', '/admin/rooms', { auth: 'admin' }, async (c) => ({ items: (await db.adminListActiveRooms(c.env.DB, c.now)).results })),

  route('POST', '/admin/rooms/:id/close', { auth: 'admin' }, async (c) => {
    const a = requireAdmin(c.user);
    const res = await callRoom(c.env, c.params.id!, 'close', {});
    if (!res.ok) return relay(res.status, await res.text());
    await db.audit(c.env.DB, newId('al_'), a.id, 'room.close', 'room', c.params.id!, {}, c.now).run();
    return { ok: true };
  }),

  route('POST', '/admin/rooms/:id/stop', { auth: 'admin' }, async (c) => {
    const a = requireAdmin(c.user);
    const res = await callRoom(c.env, c.params.id!, 'stop', {});
    if (!res.ok) return relay(res.status, await res.text());
    await db.audit(c.env.DB, newId('al_'), a.id, 'room.stop', 'room', c.params.id!, {}, c.now).run();
    return { ok: true };
  }),

  route('GET', '/admin/matches', { auth: 'admin' }, async (c) => {
    const rows = await db.adminListMatches(c.env.DB, parseCursor(c.url.searchParams.get('cursor')), PAGE + 1);
    return page(rows.results, PAGE, 'createdAt', 'matchId');
  }),

  route('GET', '/admin/metrics/summary', { auth: 'admin' }, async (c) => db.metricsSummary(c.env.DB, c.now)),
  route('GET', '/admin/analytics', { auth: 'admin' }, async (c) => adminAnalyticsOverview(c.env.DB, c.now)),
];
