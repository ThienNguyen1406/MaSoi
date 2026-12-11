import { newId } from './http';

const QUEUE_TTL_MS = 60_000;

export interface MatchmakingTicket {
  id: string;
  userId: string;
  gameCode: string;
  mode: string;
  status: 'QUEUED' | 'MATCHED' | 'CANCELLED' | 'EXPIRED';
  matchedRoomId: string | null;
  createdAt: number;
  expiresAt: number;
}

export async function expireTickets(db: D1Database, now: number) {
  await db
    .prepare("UPDATE matchmaking_tickets SET status = 'EXPIRED' WHERE status = 'QUEUED' AND expires_at < ?1")
    .bind(now)
    .run();
}

export async function findMatchableWaitingRoom(
  db: D1Database,
  userId: string,
  gameCode: string,
  preferFriends: boolean,
  now: number,
): Promise<{ roomId: string; roomCode: string } | null> {
  const rows = await db
    .prepare(
      `SELECT r.id AS roomId, r.code AS roomCode, r.host_user_id AS hostUserId,
              r.player_count AS playerCount, r.max_players AS maxPlayers,
              COALESCE(r.access_mode, r.visibility) AS accessMode,
              EXISTS (
                SELECT 1 FROM friendships f
                WHERE f.status = 'ACCEPTED'
                  AND ((f.user_a = ?1 AND f.user_b = r.host_user_id) OR (f.user_b = ?1 AND f.user_a = r.host_user_id))
              ) AS isFriendHost
       FROM game_rooms r
       WHERE r.game_code = ?2
         AND r.status = 'WAITING'
         AND r.expires_at > ?3
         AND r.password_hash IS NULL
         AND r.player_count < r.max_players
         AND NOT EXISTS (
           SELECT 1 FROM user_blocks b
           WHERE (b.blocker_id = ?1 AND b.blocked_id = r.host_user_id) OR (b.blocker_id = r.host_user_id AND b.blocked_id = ?1)
         )
         AND (
           COALESCE(r.access_mode, r.visibility) = 'PUBLIC'
           OR (
             COALESCE(r.access_mode, r.visibility) = 'FRIENDS_ONLY'
             AND EXISTS (
               SELECT 1 FROM friendships f
               WHERE f.status = 'ACCEPTED'
                 AND ((f.user_a = ?1 AND f.user_b = r.host_user_id) OR (f.user_b = ?1 AND f.user_a = r.host_user_id))
             )
           )
         )
       ORDER BY
         CASE WHEN ?4 = 1 AND isFriendHost = 1 THEN 0 ELSE 1 END,
         CASE WHEN r.player_count > 0 THEN 0 ELSE 1 END,
         r.player_count DESC,
         r.created_at ASC
       LIMIT 1`,
    )
    .bind(userId, gameCode, now, preferFriends ? 1 : 0)
    .first<{ roomId: string; roomCode: string }>();
  return rows ?? null;
}

export async function findQueuedPeer(
  db: D1Database,
  userId: string,
  gameCode: string,
  mode: string,
  skillRating: number,
  now: number,
): Promise<{ id: string; userId: string } | null> {
  const row = await db
    .prepare(
      `SELECT t.id, t.user_id AS userId
       FROM matchmaking_tickets t
       WHERE t.game_code = ?1 AND t.mode = ?2 AND t.status = 'QUEUED' AND t.expires_at > ?3 AND t.user_id <> ?4
         AND NOT EXISTS (
           SELECT 1 FROM user_blocks b
           WHERE (b.blocker_id = ?4 AND b.blocked_id = t.user_id) OR (b.blocker_id = t.user_id AND b.blocked_id = ?4)
         )
         AND (ABS(t.skill_rating - ?5) <= 250 OR (?3 - t.created_at) >= 15000)
       ORDER BY t.created_at ASC
       LIMIT 1`,
    )
    .bind(gameCode, mode, now, userId, skillRating)
    .first<{ id: string; userId: string }>();
  return row ?? null;
}

export async function upsertQueueTicket(
  db: D1Database,
  userId: string,
  gameCode: string,
  mode: string,
  preferFriends: boolean,
  skillRating: number,
  now: number,
): Promise<MatchmakingTicket> {
  const id = newId('mm_');
  const expiresAt = now + QUEUE_TTL_MS;
  await db
    .prepare(
      `INSERT INTO matchmaking_tickets (id, user_id, game_code, mode, prefer_friends, skill_rating, status, matched_room_id, created_at, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'QUEUED', NULL, ?7, ?8)
       ON CONFLICT(user_id) DO UPDATE SET
         id = ?1, game_code = ?3, mode = ?4, prefer_friends = ?5, skill_rating = ?6,
         status = 'QUEUED', matched_room_id = NULL, created_at = ?7, expires_at = ?8`,
    )
    .bind(id, userId, gameCode, mode, preferFriends ? 1 : 0, skillRating, now, expiresAt)
    .run();
  return { id, userId, gameCode, mode, status: 'QUEUED', matchedRoomId: null, createdAt: now, expiresAt };
}

export async function markTicketsMatched(db: D1Database, userIds: string[], roomId: string) {
  if (!userIds.length) return;
  const ph = userIds.map((_, i) => `?${i + 2}`).join(',');
  await db
    .prepare(`UPDATE matchmaking_tickets SET status = 'MATCHED', matched_room_id = ?1 WHERE user_id IN (${ph})`)
    .bind(roomId, ...userIds)
    .run();
}

export async function getMyMatchmakingStatus(db: D1Database, userId: string, now: number) {
  await expireTickets(db, now);
  const row = await db
    .prepare(
      `SELECT t.id, t.game_code AS gameCode, t.mode, t.status, t.matched_room_id AS roomId, r.code AS roomCode,
              t.created_at AS createdAt, t.expires_at AS expiresAt
       FROM matchmaking_tickets t
       LEFT JOIN game_rooms r ON r.id = t.matched_room_id
       WHERE t.user_id = ?1`,
    )
    .bind(userId)
    .first<Record<string, unknown>>();
  return row ?? null;
}

export async function cancelMatchmaking(db: D1Database, userId: string) {
  await db
    .prepare("UPDATE matchmaking_tickets SET status = 'CANCELLED' WHERE user_id = ?1 AND status = 'QUEUED'")
    .bind(userId)
    .run();
}
