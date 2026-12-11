import { fail } from './http';
import { safeNotify } from './notifications';
import { assertNotBlocked, blockedPair } from './social/blocks';
import { getUserSettings } from './user-settings';

export type RelationshipStatus = 'NONE' | 'REQUEST_SENT' | 'REQUEST_RECEIVED' | 'FRIEND' | 'BLOCKED';

const MAX_PENDING = 50;
const pair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

export async function getRelationship(db: D1Database, viewerId: string, otherId: string): Promise<RelationshipStatus> {
  if (viewerId === otherId) return 'NONE';
  if (await blockedPair(db, viewerId, otherId)) return 'BLOCKED';
  const [a, b] = pair(viewerId, otherId);
  const row = await db
    .prepare('SELECT status, requested_by AS requestedBy FROM friendships WHERE user_a = ?1 AND user_b = ?2')
    .bind(a, b)
    .first<{ status: string; requestedBy: string }>();
  if (!row) return 'NONE';
  if (row.status === 'ACCEPTED') return 'FRIEND';
  return row.requestedBy === viewerId ? 'REQUEST_SENT' : 'REQUEST_RECEIVED';
}

export async function areFriends(db: D1Database, a: string, b: string): Promise<boolean> {
  if (a === b) return true;
  const [u1, u2] = pair(a, b);
  const r = await db
    .prepare("SELECT 1 FROM friendships WHERE user_a = ?1 AND user_b = ?2 AND status = 'ACCEPTED' LIMIT 1")
    .bind(u1, u2)
    .first();
  return Boolean(r);
}

export async function friendIds(db: D1Database, userId: string): Promise<string[]> {
  const r = await db
    .prepare(
      `SELECT CASE WHEN f.user_a = ?1 THEN f.user_b ELSE f.user_a END AS id
       FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.user_a = ?1 THEN f.user_b ELSE f.user_a END
       WHERE (f.user_a = ?1 OR f.user_b = ?1) AND f.status = 'ACCEPTED' AND u.deleted_at IS NULL`,
    )
    .bind(userId)
    .all<{ id: string }>();
  return r.results.map((x) => x.id);
}

export async function listFriends(db: D1Database, userId: string) {
  const r = await db
    .prepare(
      `SELECT u.id AS userId, u.username, COALESCE(p.display_name, u.username) AS displayName, p.avatar_key AS avatarKey, f.status, f.requested_by AS requestedBy
       FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.user_a = ?1 THEN f.user_b ELSE f.user_a END
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE (f.user_a = ?1 OR f.user_b = ?1) AND u.deleted_at IS NULL
       ORDER BY f.updated_at DESC`,
    )
    .bind(userId)
    .all<{ userId: string; username: string; displayName: string; avatarKey: string | null; status: string; requestedBy: string }>();
  const view = (rows: typeof r.results) => rows.map(({ status: _s, requestedBy: _r, ...x }) => x);
  return {
    friends: view(r.results.filter((x) => x.status === 'ACCEPTED')),
    incoming: view(r.results.filter((x) => x.status === 'PENDING' && x.requestedBy !== userId)),
    outgoing: view(r.results.filter((x) => x.status === 'PENDING' && x.requestedBy === userId)),
  };
}

/** Suggest registered players from shared matches or mutual friends, excluding existing friends/requests/blocks. */
export async function suggestFriends(db: D1Database, userId: string, limit = 10) {
  const r = await db
    .prepare(
      `SELECT u.id AS userId, u.username, COALESCE(p.display_name, u.username) AS displayName, p.avatar_key AS avatarKey,
              (SELECT COUNT(*) FROM match_players mp1 JOIN match_players mp2 ON mp1.match_id = mp2.match_id
               WHERE mp1.user_id = ?1 AND mp2.user_id = u.id) AS sharedMatches
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id <> ?1
         AND u.deleted_at IS NULL
         AND u.account_type = 'REGISTERED'
         AND NOT EXISTS (
           SELECT 1 FROM friendships f
           WHERE (f.user_a = ?1 AND f.user_b = u.id) OR (f.user_a = u.id AND f.user_b = ?1)
         )
         AND NOT EXISTS (
           SELECT 1 FROM user_blocks b
           WHERE (b.blocker_id = ?1 AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?1)
         )
       ORDER BY sharedMatches DESC, u.created_at DESC
       LIMIT ?2`,
    )
    .bind(userId, limit)
    .all<{ userId: string; username: string; displayName: string; avatarKey: string | null; sharedMatches: number }>();
  return r.results.map((x) => ({
    userId: x.userId,
    username: x.username,
    displayName: x.displayName,
    avatarKey: x.avatarKey,
    reason: x.sharedMatches > 0 ? `Đã chơi cùng ${x.sharedMatches} ván` : 'Người chơi trên Cổng Game',
  }));
}

/** Send a request by username; when they already asked you, this accepts it. Repeats change nothing. */
export async function requestFriend(db: D1Database, userId: string, username: string, now: number): Promise<void> {
  const other = await db
    .prepare("SELECT id FROM users WHERE username = ?1 AND deleted_at IS NULL AND account_type = 'REGISTERED'")
    .bind(username)
    .first<{ id: string }>();
  if (!other) fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng này');
  if (other!.id === userId) fail(400, 'SELF', 'Bạn không thể kết bạn với chính mình');
  await assertNotBlocked(db, userId, other!.id);

  const [a, b] = pair(userId, other!.id);
  const existing = await db
    .prepare('SELECT status, requested_by AS requestedBy FROM friendships WHERE user_a = ?1 AND user_b = ?2')
    .bind(a, b)
    .first<{ status: string; requestedBy: string }>();

  if (existing?.status === 'ACCEPTED') return;
  if (existing?.status === 'PENDING' && existing.requestedBy === userId) return;

  if (!existing) {
    const otherSettings = await getUserSettings(db, other!.id);
    if (!otherSettings.allowFriendRequests) fail(403, 'FRIEND_REQUESTS_DISABLED', 'Người chơi này hiện không nhận lời mời kết bạn');
    const pending = await db
      .prepare("SELECT COUNT(*) AS n FROM friendships WHERE requested_by = ?1 AND status = 'PENDING'")
      .bind(userId)
      .first<{ n: number }>();
    if ((pending?.n ?? 0) >= MAX_PENDING) fail(429, 'TOO_MANY_REQUESTS', 'Bạn có quá nhiều lời mời đang chờ');
  }

  await db
    .prepare(
      `INSERT INTO friendships (user_a, user_b, requested_by, status, created_at, updated_at) VALUES (?1, ?2, ?3, 'PENDING', ?4, ?4)
       ON CONFLICT(user_a, user_b) DO UPDATE SET status = 'ACCEPTED', updated_at = ?4 WHERE status = 'PENDING' AND requested_by <> ?3`,
    )
    .bind(a, b, userId, now)
    .run();

  const sender = await db
    .prepare('SELECT COALESCE(p.display_name, u.username) AS name FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?1')
    .bind(userId)
    .first<{ name: string }>();
  const senderName = sender?.name ?? 'Một người chơi';

  if (existing?.status === 'PENDING' && existing.requestedBy !== userId) {
    await safeNotify(
      db,
      {
        userId: other!.id,
        type: 'FRIEND_ACCEPTED',
        title: 'Đã trở thành bạn bè',
        body: `${senderName} đã chấp nhận lời mời kết bạn của bạn`,
        deepLink: '/friends/',
        payload: { dedupeKey: `friend_acc:${userId}:${other!.id}`, actorId: userId },
      },
      now,
    );
  } else {
    await safeNotify(
      db,
      {
        userId: other!.id,
        type: 'FRIEND_REQUEST',
        title: 'Lời mời kết bạn mới',
        body: `${senderName} muốn kết bạn với bạn`,
        deepLink: '/friends/',
        payload: { dedupeKey: `friend_req:${userId}:${other!.id}`, actorId: userId, senderName },
      },
      now,
    );
  }
}

export async function acceptFriend(db: D1Database, userId: string, otherId: string, now: number): Promise<void> {
  await assertNotBlocked(db, userId, otherId);
  const [a, b] = pair(userId, otherId);
  const r = await db
    .prepare("UPDATE friendships SET status = 'ACCEPTED', updated_at = ?4 WHERE user_a = ?1 AND user_b = ?2 AND status = 'PENDING' AND requested_by <> ?3")
    .bind(a, b, userId, now)
    .run();
  if (!r.meta.changes) fail(404, 'REQUEST_NOT_FOUND', 'Không còn lời mời này');

  const accepter = await db
    .prepare('SELECT COALESCE(p.display_name, u.username) AS name FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?1')
    .bind(userId)
    .first<{ name: string }>();
  await safeNotify(
    db,
    {
      userId: otherId,
      type: 'FRIEND_ACCEPTED',
      title: 'Lời mời kết bạn được chấp nhận',
      body: `${accepter?.name ?? 'Người chơi'} đã trở thành bạn bè với bạn`,
      deepLink: '/friends/',
      payload: { dedupeKey: `friend_acc:${userId}:${otherId}`, actorId: userId },
    },
    now,
  );
}

/** Decline, cancel or unfriend: the caller is always one side of the pair. */
export async function removeFriend(db: D1Database, userId: string, otherId: string): Promise<void> {
  await db.prepare('DELETE FROM friendships WHERE user_a = ?1 AND user_b = ?2').bind(...pair(userId, otherId)).run();
}
