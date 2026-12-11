import { fail, newId } from '../http';
import { areFriends } from '../friends';
import { blockedPair } from './blocks';

export type ActivityEventType =
  | 'MATCH_WIN'
  | 'ACHIEVEMENT_UNLOCKED'
  | 'LEVEL_UP'
  | 'TOURNAMENT_CREATED'
  | 'TOURNAMENT_WON'
  | 'MISSION_COMPLETED'
  | 'PERSONAL_BEST';

export type ActivityVisibility = 'PUBLIC' | 'FRIENDS' | 'PRIVATE';
export type ActivityReactionType = 'LIKE' | 'FIRE' | 'CLAP' | 'PARTY';

export async function recordActivity(
  db: D1Database,
  ev: {
    actorUserId: string;
    eventType: ActivityEventType;
    gameCode?: string | null;
    visibility?: ActivityVisibility;
    targetUrl?: string | null;
    metadata?: Record<string, unknown>;
  },
  now: number,
): Promise<string | null> {
  try {
    const id = newId('act_');
    await db
      .prepare(
        `INSERT INTO activity_events (id, actor_user_id, event_type, game_code, visibility, target_url, metadata_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
      )
      .bind(
        id,
        ev.actorUserId,
        ev.eventType,
        ev.gameCode ?? null,
        ev.visibility ?? 'FRIENDS',
        ev.targetUrl ?? null,
        JSON.stringify(ev.metadata ?? {}),
        now,
      )
      .run();
    return id;
  } catch (e) {
    if (/no such table:\s*activity_events/i.test(String(e))) return null;
    throw e;
  }
}

export async function listActivityFeed(
  db: D1Database,
  viewerId: string | null,
  opts: { scope?: 'friends' | 'global' | 'user'; targetUserId?: string; before?: number; limit?: number } = {},
) {
  const scope = opts.scope ?? (viewerId ? 'friends' : 'global');
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  const before = opts.before ?? Number.MAX_SAFE_INTEGER;

  let rows: {
    id: string;
    actorUserId: string;
    actorUsername: string;
    actorName: string;
    actorAvatarKey: string | null;
    eventType: ActivityEventType;
    gameCode: string | null;
    visibility: ActivityVisibility;
    targetUrl: string | null;
    metadataJson: string;
    createdAt: number;
  }[] = [];

  if (scope === 'user' && opts.targetUserId) {
    if (viewerId && viewerId !== opts.targetUserId && (await blockedPair(db, viewerId, opts.targetUserId))) {
      return [];
    }
    const isSelf = viewerId === opts.targetUserId;
    const isFriend = viewerId ? await areFriends(db, viewerId, opts.targetUserId) : false;
    const visClause = isSelf
      ? "a.visibility IN ('PUBLIC', 'FRIENDS', 'PRIVATE')"
      : isFriend
        ? "a.visibility IN ('PUBLIC', 'FRIENDS')"
        : "a.visibility = 'PUBLIC'";
    const r = await db
      .prepare(
        `SELECT a.id, a.actor_user_id AS actorUserId, u.username AS actorUsername,
                COALESCE(p.display_name, u.username) AS actorName, p.avatar_key AS actorAvatarKey,
                a.event_type AS eventType, a.game_code AS gameCode, a.visibility,
                a.target_url AS targetUrl, a.metadata_json AS metadataJson, a.created_at AS createdAt
         FROM activity_events a
         JOIN users u ON u.id = a.actor_user_id
         LEFT JOIN user_profiles p ON p.user_id = u.id
         WHERE a.actor_user_id = ?1 AND u.deleted_at IS NULL AND ${visClause} AND a.created_at < ?2
         ORDER BY a.created_at DESC LIMIT ?3`,
      )
      .bind(opts.targetUserId, before, limit)
      .all<(typeof rows)[number]>();
    rows = r.results;
  } else if (scope === 'friends' && viewerId) {
    const r = await db
      .prepare(
        `SELECT a.id, a.actor_user_id AS actorUserId, u.username AS actorUsername,
                COALESCE(p.display_name, u.username) AS actorName, p.avatar_key AS actorAvatarKey,
                a.event_type AS eventType, a.game_code AS gameCode, a.visibility,
                a.target_url AS targetUrl, a.metadata_json AS metadataJson, a.created_at AS createdAt
         FROM activity_events a
         JOIN users u ON u.id = a.actor_user_id
         LEFT JOIN user_profiles p ON p.user_id = u.id
         WHERE u.deleted_at IS NULL
           AND a.created_at < ?2
           AND (
             a.actor_user_id = ?1
             OR (
               a.visibility IN ('PUBLIC', 'FRIENDS')
               AND EXISTS (
                 SELECT 1 FROM friendships f
                 WHERE f.status = 'ACCEPTED'
                   AND ((f.user_a = ?1 AND f.user_b = a.actor_user_id) OR (f.user_b = ?1 AND f.user_a = a.actor_user_id))
               )
             )
           )
           AND NOT EXISTS (
             SELECT 1 FROM user_blocks b
             WHERE (b.blocker_id = ?1 AND b.blocked_id = a.actor_user_id) OR (b.blocker_id = a.actor_user_id AND b.blocked_id = ?1)
           )
         ORDER BY a.created_at DESC LIMIT ?3`,
      )
      .bind(viewerId, before, limit)
      .all<(typeof rows)[number]>();
    rows = r.results;
  } else {
    const r = await db
      .prepare(
        `SELECT a.id, a.actor_user_id AS actorUserId, u.username AS actorUsername,
                COALESCE(p.display_name, u.username) AS actorName, p.avatar_key AS actorAvatarKey,
                a.event_type AS eventType, a.game_code AS gameCode, a.visibility,
                a.target_url AS targetUrl, a.metadata_json AS metadataJson, a.created_at AS createdAt
         FROM activity_events a
         JOIN users u ON u.id = a.actor_user_id
         LEFT JOIN user_profiles p ON p.user_id = u.id
         WHERE u.deleted_at IS NULL AND a.visibility = 'PUBLIC' AND a.created_at < ?1
           AND (?2 IS NULL OR NOT EXISTS (
             SELECT 1 FROM user_blocks b
             WHERE (b.blocker_id = ?2 AND b.blocked_id = a.actor_user_id) OR (b.blocker_id = a.actor_user_id AND b.blocked_id = ?2)
           ))
         ORDER BY a.created_at DESC LIMIT ?3`,
      )
      .bind(before, viewerId, limit)
      .all<(typeof rows)[number]>();
    rows = r.results;
  }

  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const ph = ids.map((_, i) => `?${i + 1}`).join(',');

  const [rxRows, cmtRows] = await Promise.all([
    db
      .prepare(`SELECT activity_id AS activityId, user_id AS userId, reaction FROM activity_reactions WHERE activity_id IN (${ph})`)
      .bind(...ids)
      .all<{ activityId: string; userId: string; reaction: ActivityReactionType }>(),
    db
      .prepare(
        `SELECT c.id, c.activity_id AS activityId, c.user_id AS userId,
                COALESCE(p.display_name, u.username) AS authorName, c.body, c.created_at AS createdAt
         FROM activity_comments c
         JOIN users u ON u.id = c.user_id
         LEFT JOIN user_profiles p ON p.user_id = u.id
         WHERE c.activity_id IN (${ph}) AND u.deleted_at IS NULL
         ORDER BY c.created_at ASC`,
      )
      .bind(...ids)
      .all<{ id: string; activityId: string; userId: string; authorName: string; body: string; createdAt: number }>(),
  ]);

  const rxByAct = new Map<string, { counts: Record<string, number>; mine: ActivityReactionType | null; total: number }>();
  for (const r of rxRows.results) {
    const entry = rxByAct.get(r.activityId) ?? { counts: {}, mine: null, total: 0 };
    entry.counts[r.reaction] = (entry.counts[r.reaction] ?? 0) + 1;
    entry.total++;
    if (viewerId && r.userId === viewerId) entry.mine = r.reaction;
    rxByAct.set(r.activityId, entry);
  }

  const cmtByAct = new Map<string, { id: string; userId: string; authorName: string; body: string; createdAt: number }[]>();
  for (const c of cmtRows.results) {
    const list = cmtByAct.get(c.activityId) ?? [];
    list.push({ id: c.id, userId: c.userId, authorName: c.authorName, body: c.body, createdAt: c.createdAt });
    cmtByAct.set(c.activityId, list);
  }

  return rows.map((r) => {
    const rx = rxByAct.get(r.id) ?? { counts: {}, mine: null, total: 0 };
    const comments = cmtByAct.get(r.id) ?? [];
    let metadata: Record<string, unknown> = {};
    try {
      metadata = JSON.parse(r.metadataJson || '{}');
    } catch {
      metadata = {};
    }
    return {
      id: r.id,
      actorUserId: r.actorUserId,
      actorUsername: r.actorUsername,
      actorName: r.actorName,
      actorAvatarKey: r.actorAvatarKey,
      eventType: r.eventType,
      gameCode: r.gameCode,
      visibility: r.visibility,
      targetUrl: r.targetUrl,
      metadata,
      createdAt: r.createdAt,
      reactions: rx.counts,
      reactionCount: rx.total,
      myReaction: rx.mine,
      commentCount: comments.length,
      comments: comments.slice(-3),
    };
  });
}

async function assertCanViewActivity(db: D1Database, viewerId: string, activityId: string) {
  const row = await db
    .prepare('SELECT id, actor_user_id AS actorUserId, visibility FROM activity_events WHERE id = ?1')
    .bind(activityId)
    .first<{ id: string; actorUserId: string; visibility: ActivityVisibility }>();
  if (!row) fail(404, 'ACTIVITY_NOT_FOUND', 'Không tìm thấy hoạt động này');
  if (row!.actorUserId === viewerId) return row!;
  if (await blockedPair(db, viewerId, row!.actorUserId)) fail(403, 'BLOCKED', 'Không thể tương tác');
  if (row!.visibility === 'PRIVATE') fail(404, 'ACTIVITY_NOT_FOUND', 'Không tìm thấy hoạt động này');
  if (row!.visibility === 'FRIENDS' && !(await areFriends(db, viewerId, row!.actorUserId))) {
    fail(403, 'FORBIDDEN', 'Chỉ bạn bè mới có thể tương tác');
  }
  return row!;
}

export async function reactToActivity(
  db: D1Database,
  userId: string,
  activityId: string,
  reaction: ActivityReactionType,
  now: number,
) {
  await assertCanViewActivity(db, userId, activityId);
  const existing = await db
    .prepare('SELECT reaction FROM activity_reactions WHERE activity_id = ?1 AND user_id = ?2')
    .bind(activityId, userId)
    .first<{ reaction: ActivityReactionType }>();
  if (existing?.reaction === reaction) {
    await db.prepare('DELETE FROM activity_reactions WHERE activity_id = ?1 AND user_id = ?2').bind(activityId, userId).run();
    return { active: false, reaction: null };
  }
  await db
    .prepare(
      `INSERT INTO activity_reactions (activity_id, user_id, reaction, created_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(activity_id, user_id) DO UPDATE SET reaction = ?3, created_at = ?4`,
    )
    .bind(activityId, userId, reaction, now)
    .run();
  return { active: true, reaction };
}

export async function commentOnActivity(db: D1Database, userId: string, activityId: string, rawBody: string, now: number) {
  await assertCanViewActivity(db, userId, activityId);
  const body = rawBody.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (!body || body.length > 240) fail(400, 'INVALID_COMMENT', 'Bình luận từ 1 đến 240 ký tự');
  const id = newId('ac_');
  await db
    .prepare('INSERT INTO activity_comments (id, activity_id, user_id, body, created_at) VALUES (?1, ?2, ?3, ?4, ?5)')
    .bind(id, activityId, userId, body, now)
    .run();
  return { id, activityId, userId, body, createdAt: now };
}
