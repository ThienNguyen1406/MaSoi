import { fail } from './http';

const MAX_PENDING = 50;
const pair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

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

/** Send a request by username; when they already asked you, this accepts it. Repeats change nothing. */
export async function requestFriend(db: D1Database, userId: string, username: string, now: number): Promise<void> {
  const other = await db
    .prepare("SELECT id FROM users WHERE username = ?1 AND deleted_at IS NULL AND account_type = 'REGISTERED'")
    .bind(username)
    .first<{ id: string }>();
  if (!other) fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng này');
  if (other!.id === userId) fail(400, 'SELF', 'Bạn không thể kết bạn với chính mình');
  const pending = await db.prepare("SELECT COUNT(*) AS n FROM friendships WHERE requested_by = ?1 AND status = 'PENDING'").bind(userId).first<{ n: number }>();
  if ((pending?.n ?? 0) >= MAX_PENDING) fail(429, 'TOO_MANY_REQUESTS', 'Bạn có quá nhiều lời mời đang chờ');
  const [a, b] = pair(userId, other!.id);
  await db
    .prepare(
      `INSERT INTO friendships (user_a, user_b, requested_by, status, created_at, updated_at) VALUES (?1, ?2, ?3, 'PENDING', ?4, ?4)
       ON CONFLICT(user_a, user_b) DO UPDATE SET status = 'ACCEPTED', updated_at = ?4 WHERE status = 'PENDING' AND requested_by <> ?3`,
    )
    .bind(a, b, userId, now)
    .run();
}

export async function acceptFriend(db: D1Database, userId: string, otherId: string, now: number): Promise<void> {
  const [a, b] = pair(userId, otherId);
  const r = await db
    .prepare("UPDATE friendships SET status = 'ACCEPTED', updated_at = ?4 WHERE user_a = ?1 AND user_b = ?2 AND status = 'PENDING' AND requested_by <> ?3")
    .bind(a, b, userId, now)
    .run();
  if (!r.meta.changes) fail(404, 'REQUEST_NOT_FOUND', 'Không còn lời mời này');
}

/** Decline, cancel or unfriend: the caller is always one side of the pair. */
export async function removeFriend(db: D1Database, userId: string, otherId: string): Promise<void> {
  await db.prepare('DELETE FROM friendships WHERE user_a = ?1 AND user_b = ?2').bind(...pair(userId, otherId)).run();
}
