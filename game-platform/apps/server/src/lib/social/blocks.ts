import { fail } from '../http';

/** Either side blocked the other. */
export async function blockedPair(db: D1Database, a: string, b: string): Promise<boolean> {
  const r = await db
    .prepare(
      `SELECT 1 FROM user_blocks WHERE (blocker_id = ?1 AND blocked_id = ?2) OR (blocker_id = ?2 AND blocked_id = ?1) LIMIT 1`,
    )
    .bind(a, b)
    .first();
  return !!r;
}

export async function assertNotBlocked(db: D1Database, a: string, b: string): Promise<void> {
  if (await blockedPair(db, a, b)) fail(403, 'BLOCKED', 'Không thể tương tác với người này');
}

export async function blockUser(db: D1Database, blockerId: string, blockedId: string, now: number): Promise<void> {
  if (blockerId === blockedId) fail(400, 'SELF', 'Bạn không thể chặn chính mình');
  const other = await db.prepare('SELECT id FROM users WHERE id = ?1 AND deleted_at IS NULL').bind(blockedId).first();
  if (!other) fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng này');
  await db.prepare('INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (?1, ?2, ?3)').bind(blockerId, blockedId, now).run();
  const a = blockerId < blockedId ? blockerId : blockedId;
  const b = blockerId < blockedId ? blockedId : blockerId;
  await db.prepare('DELETE FROM friendships WHERE user_a = ?1 AND user_b = ?2').bind(a, b).run();
}

export async function unblockUser(db: D1Database, blockerId: string, blockedId: string): Promise<void> {
  await db.prepare('DELETE FROM user_blocks WHERE blocker_id = ?1 AND blocked_id = ?2').bind(blockerId, blockedId).run();
}

export async function listBlocked(db: D1Database, blockerId: string) {
  const r = await db
    .prepare(
      `SELECT u.id AS userId, u.username, COALESCE(p.display_name, u.username) AS displayName, p.avatar_key AS avatarKey, b.created_at AS blockedAt
       FROM user_blocks b
       JOIN users u ON u.id = b.blocked_id
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE b.blocker_id = ?1 AND u.deleted_at IS NULL
       ORDER BY b.created_at DESC`,
    )
    .bind(blockerId)
    .all<{ userId: string; username: string; displayName: string; avatarKey: string | null; blockedAt: number }>();
  return r.results;
}