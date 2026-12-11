import { fail, newId } from './http';
import { getUserSettings, type NotificationCategory } from './user-settings';

export type NotificationType =
  | 'FRIEND_REQUEST'
  | 'FRIEND_ACCEPTED'
  | 'GAME_INVITE'
  | 'ROOM_INVITE'
  | 'CHALLENGE'
  | 'TOURNAMENT'
  | 'ACHIEVEMENT'
  | 'MISSION_COMPLETED'
  | 'REWARD_RECEIVED'
  | 'FRIEND_ACTIVITY'
  | 'SYSTEM';

const DEDUP_MS = 24 * 60 * 60 * 1000;
const HOURLY_CAP = 40;

const TYPE_CATEGORY: Record<NotificationType, NotificationCategory | null> = {
  FRIEND_REQUEST: 'social',
  FRIEND_ACCEPTED: 'social',
  GAME_INVITE: 'invites',
  ROOM_INVITE: 'invites',
  CHALLENGE: 'competition',
  TOURNAMENT: 'competition',
  ACHIEVEMENT: 'rewards',
  MISSION_COMPLETED: 'rewards',
  REWARD_RECEIVED: 'rewards',
  FRIEND_ACTIVITY: 'activity',
  SYSTEM: null,
};

/**
 * Insert a notification respecting user preferences, deduplication, and hourly anti-spam cap.
 * Returns notification ID or null if suppressed/deduplicated.
 */
export async function notify(
  db: D1Database,
  row: {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    deepLink?: string | null;
    payload?: Record<string, unknown>;
  },
  now: number,
): Promise<string | null> {
  const cat = TYPE_CATEGORY[row.type];
  if (cat) {
    const settings = await getUserSettings(db, row.userId);
    if (!settings.notificationPrefs[cat]) return null;
  }

  const payload = row.payload ?? {};
  const dedupeKey = typeof payload.dedupeKey === 'string' ? payload.dedupeKey : null;
  if (dedupeKey) {
    const dup = await db
      .prepare(
        `SELECT id FROM notifications
         WHERE user_id = ?1 AND type = ?2 AND created_at > ?3
           AND json_extract(payload_json, '$.dedupeKey') = ?4
         LIMIT 1`,
      )
      .bind(row.userId, row.type, now - DEDUP_MS, dedupeKey)
      .first<{ id: string }>();
    if (dup) return null;
  }

  if (row.type !== 'SYSTEM') {
    const recent = await db
      .prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ?1 AND created_at > ?2')
      .bind(row.userId, now - 3_600_000)
      .first<{ n: number }>();
    if ((recent?.n ?? 0) >= HOURLY_CAP) return null;
  }

  const id = newId('ntf_');
  const deepLink = row.deepLink ?? (typeof payload.deepLink === 'string' ? payload.deepLink : null);
  await db
    .prepare(
      `INSERT INTO notifications (id, user_id, type, title, body, deep_link, payload_json, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
    )
    .bind(id, row.userId, row.type, row.title, row.body, deepLink, JSON.stringify(payload), now)
    .run();
  return id;
}

/** Best-effort wrapper so minimal unit test DBs without the notifications table never throw. */
export async function safeNotify(
  db: D1Database,
  row: Parameters<typeof notify>[1],
  now: number,
): Promise<string | null> {
  try {
    return await notify(db, row, now);
  } catch (e) {
    if (/no such table:\s*notifications/i.test(String(e))) return null;
    throw e;
  }
}

export async function listNotifications(
  db: D1Database,
  userId: string,
  opts: { limit?: number; before?: number; unreadOnly?: boolean } | number = 30,
) {
  const limit = typeof opts === 'number' ? opts : Math.min(Math.max(opts.limit ?? 30, 1), 100);
  const before = typeof opts === 'number' ? Number.MAX_SAFE_INTEGER : (opts.before ?? Number.MAX_SAFE_INTEGER);
  const unreadOnly = typeof opts === 'number' ? false : Boolean(opts.unreadOnly);

  const r = await db
    .prepare(
      `SELECT id, type, title, body, deep_link AS deepLink, payload_json AS payloadJson, read_at AS readAt, created_at AS createdAt
       FROM notifications
       WHERE user_id = ?1 AND created_at < ?2 AND (?3 = 0 OR read_at IS NULL)
       ORDER BY created_at DESC LIMIT ?4`,
    )
    .bind(userId, before, unreadOnly ? 1 : 0, limit)
    .all<{
      id: string;
      type: NotificationType;
      title: string;
      body: string;
      deepLink: string | null;
      payloadJson: string;
      readAt: number | null;
      createdAt: number;
    }>();
  return r.results.map((n) => ({
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    deepLink: n.deepLink,
    payload: JSON.parse(n.payloadJson || '{}') as Record<string, unknown>,
    readAt: n.readAt,
    createdAt: n.createdAt,
  }));
}

export async function unreadCount(db: D1Database, userId: string) {
  const r = await db
    .prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ?1 AND read_at IS NULL')
    .bind(userId)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

export async function markRead(db: D1Database, userId: string, id: string, now: number): Promise<void> {
  const exists = await db
    .prepare('SELECT id, read_at AS readAt FROM notifications WHERE id = ?1 AND user_id = ?2')
    .bind(id, userId)
    .first<{ id: string; readAt: number | null }>();
  if (!exists) fail(404, 'NOT_FOUND', 'Không tìm thấy thông báo');
  if (exists!.readAt === null) {
    await db.prepare('UPDATE notifications SET read_at = ?3 WHERE id = ?1 AND user_id = ?2').bind(id, userId, now).run();
  }
}

export async function markAllRead(db: D1Database, userId: string, now: number): Promise<void> {
  await db.prepare('UPDATE notifications SET read_at = ?2 WHERE user_id = ?1 AND read_at IS NULL').bind(userId, now).run();
}
