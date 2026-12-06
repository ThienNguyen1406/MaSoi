/** Own profile: name, bio, email, password, avatar (R2). Avatars are served back read-only. */
import { requireUser } from '../lib/auth';
import * as db from '../lib/db';
import { fail } from '../lib/http';
import { AVATAR_MAX_BYTES, newAvatarKey, sniffImage } from '../lib/image';
import { hashPassword, verifyPassword } from '../lib/password';
import { rateLimit } from '../lib/rate-limit';
import type { Ctx } from './core';
import { route } from './core';
import { changePasswordBody, profilePatchBody } from './schemas';

const AVATAR_UPLOADS_PER_HOUR = 10;

async function myProfile(c: Ctx) {
  const u = (await db.findUserById(c.env.DB, requireUser(c.user).id)) ?? fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');
  const { passwordHash: _p, ...rest } = u;
  return { profile: rest, avatarUploads: !!c.env.AVATARS };
}

async function checkPassword(c: Ctx, userId: string, password: string | undefined) {
  const row = await db.findUserById(c.env.DB, userId);
  if (!password || !row?.passwordHash || !(await verifyPassword(password, row.passwordHash))) fail(403, 'WRONG_PASSWORD', 'Mật khẩu hiện tại không đúng');
}

export const profileRoutes = [
  route('GET', '/users/me/profile', { auth: 'user' }, myProfile),

  route('PATCH', '/users/me/profile', { auth: 'user', body: profilePatchBody }, async (c) => {
    const u = requireUser(c.user);
    const stmts = [db.updateProfile(c.env.DB, u.id, { displayName: c.body.displayName, bio: c.body.bio }, c.now)];
    if (c.body.email !== undefined) {
      if (u.accountType !== 'REGISTERED') fail(400, 'NOT_REGISTERED', 'Hãy nâng cấp tài khoản trước khi thêm email');
      const current = (await db.findUserById(c.env.DB, u.id))?.email ?? '';
      if (c.body.email.toLowerCase() !== current.toLowerCase()) {
        await checkPassword(c, u.id, c.body.currentPassword);
        stmts.push(db.setEmail(c.env.DB, u.id, c.body.email || null, c.now));
      }
    }
    try {
      await c.env.DB.batch(stmts);
    } catch (e) {
      if (db.isUniqueError(e)) fail(409, 'EMAIL_TAKEN', 'Email này đã được tài khoản khác dùng');
      throw e;
    }
    return myProfile(c);
  }),

  route('POST', '/users/me/password', { auth: 'user', body: changePasswordBody }, async (c) => {
    const u = requireUser(c.user);
    if (u.accountType !== 'REGISTERED') fail(400, 'NOT_REGISTERED', 'Tài khoản khách không có mật khẩu');
    await checkPassword(c, u.id, c.body.currentPassword);
    await c.env.DB.batch([
      db.setPassword(c.env.DB, u.id, await hashPassword(c.body.newPassword), c.now),
      db.invalidateResets(c.env.DB, u.id, c.now),
      db.revokeOtherSessions(c.env.DB, u.id, u.sessionId, c.now),
    ]);
    return { ok: true };
  }),

  // Raw image body (not JSON). The browser crops it to 256 px first, so 512 KB is plenty.
  route('POST', '/users/me/avatar', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    const bucket = c.env.AVATARS ?? fail(503, 'AVATARS_DISABLED', 'Tính năng ảnh đại diện chưa được bật');
    if (Number(c.req.headers.get('content-length') ?? 0) > AVATAR_MAX_BYTES) fail(413, 'PAYLOAD_TOO_LARGE', 'Ảnh quá lớn (tối đa 512 KB)');
    await rateLimit(c.env.DB, 'avatar', u.id, AVATAR_UPLOADS_PER_HOUR, 3_600_000, c.now);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (bytes.length > AVATAR_MAX_BYTES) fail(413, 'PAYLOAD_TOO_LARGE', 'Ảnh quá lớn (tối đa 512 KB)');
    const type = sniffImage(bytes) ?? fail(415, 'BAD_IMAGE', 'Chỉ nhận ảnh PNG, JPEG hoặc WebP');
    const key = newAvatarKey(u.id);
    await bucket.put(key, bytes, { httpMetadata: { contentType: type } });
    await db.setAvatarKey(c.env.DB, u.id, key, c.now).run();
    if (u.avatarKey) c.exec.waitUntil(bucket.delete(u.avatarKey).catch(() => undefined));
    return { avatarKey: key };
  }),

  route('DELETE', '/users/me/avatar', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    await db.setAvatarKey(c.env.DB, u.id, null, c.now).run();
    if (u.avatarKey && c.env.AVATARS) c.exec.waitUntil(c.env.AVATARS.delete(u.avatarKey).catch(() => undefined));
    return { ok: true };
  }),

  route('GET', '/avatars/:userId/:file', { auth: 'none' }, async (c) => {
    const obj = await c.env.AVATARS?.get(`${c.params.userId}/${c.params.file}`);
    if (!obj) fail(404, 'NOT_FOUND', 'Không tìm thấy ảnh');
    const type = obj!.httpMetadata?.contentType ?? '';
    if (!type.startsWith('image/')) fail(404, 'NOT_FOUND', 'Không tìm thấy ảnh');
    return new Response(obj!.body, {
      headers: {
        'content-type': type,
        'cache-control': 'public, max-age=31536000, immutable',
        'content-security-policy': "default-src 'none'; sandbox",
      },
    });
  }),
];
