import * as db from '../db';
import { fail, newId } from '../http';
import { safeNotify } from '../notifications';
import { assertNotBlocked } from './blocks';

export type InvitationType = 'ROOM' | 'GAME' | 'CHALLENGE' | 'TOURNAMENT';

const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_PENDING_SENT = 25;
const PAIR_WINDOW_MS = 10 * 60 * 1000;
const MAX_PAIR_WINDOW = 5;

function need<T>(v: T | null | undefined, status: number, code: string, msg: string): NonNullable<T> {
  if (v == null) fail(status, code, msg);
  return v as NonNullable<T>;
}

async function expireStale(database: D1Database, now: number) {
  await database
    .prepare("UPDATE invitations SET status = 'EXPIRED', updated_at = ?1 WHERE status = 'PENDING' AND expires_at < ?1")
    .bind(now)
    .run();
}

async function assertInviteQuota(database: D1Database, senderId: string, receiverId: string, now: number) {
  const pending = await database
    .prepare("SELECT COUNT(*) AS n FROM invitations WHERE sender_id = ?1 AND status = 'PENDING' AND expires_at > ?2")
    .bind(senderId, now)
    .first<{ n: number }>();
  if ((pending?.n ?? 0) >= MAX_PENDING_SENT) {
    fail(429, 'TOO_MANY_INVITATIONS', 'Bạn đang có quá nhiều lời mời chưa phản hồi');
  }
  const burst = await database
    .prepare('SELECT COUNT(*) AS n FROM invitations WHERE sender_id = ?1 AND receiver_id = ?2 AND created_at > ?3')
    .bind(senderId, receiverId, now - PAIR_WINDOW_MS)
    .first<{ n: number }>();
  if ((burst?.n ?? 0) >= MAX_PAIR_WINDOW) {
    fail(429, 'INVITE_RATE_LIMIT', 'Bạn vừa gửi nhiều lời mời cho người này, hãy chờ ít phút');
  }
}

export async function createRoomInvitation(
  database: D1Database,
  senderId: string,
  receiverId: string,
  roomId: string,
  now: number,
  message?: string,
) {
  await expireStale(database, now);
  if (senderId === receiverId) fail(400, 'SELF', 'Bạn không thể mời chính mình');
  await assertNotBlocked(database, senderId, receiverId);
  const receiver = await database
    .prepare("SELECT id FROM users WHERE id = ?1 AND deleted_at IS NULL AND account_type = 'REGISTERED'")
    .bind(receiverId)
    .first();
  if (!receiver) fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người nhận');
  const room = need(await db.getRoom(database, roomId), 404, 'ROOM_NOT_FOUND', 'Không tìm thấy phòng');
  if (room.status !== 'WAITING' && room.status !== 'PLAYING') fail(400, 'ROOM_CLOSED', 'Phòng không còn mở');
  const players = await database
    .prepare('SELECT COUNT(*) AS n FROM room_players WHERE room_id = ?1 AND left_at IS NULL')
    .bind(roomId)
    .first<{ n: number }>();
  if ((players?.n ?? 0) >= room.maxPlayers) fail(400, 'ROOM_FULL', 'Phòng đã đủ người');
  const inRoom = await database
    .prepare('SELECT 1 FROM room_players WHERE room_id = ?1 AND user_id = ?2 AND left_at IS NULL')
    .bind(roomId, senderId)
    .first();
  if (!inRoom && room.hostUserId !== senderId) fail(403, 'NOT_IN_ROOM', 'Bạn cần ở trong phòng để mời bạn bè');

  const pending = await database
    .prepare(
      "SELECT id FROM invitations WHERE sender_id = ?1 AND receiver_id = ?2 AND room_id = ?3 AND type = 'ROOM' AND status = 'PENDING' AND expires_at > ?4",
    )
    .bind(senderId, receiverId, roomId, now)
    .first<{ id: string }>();
  if (pending) return getInvitation(database, pending.id, senderId);

  await assertInviteQuota(database, senderId, receiverId, now);

  const id = newId('inv_');
  const expiresAt = now + INVITE_TTL_MS;
  const deepLink = `/room/?id=${encodeURIComponent(roomId)}`;
  await database
    .prepare(
      `INSERT INTO invitations (id, sender_id, receiver_id, type, status, room_id, game_code, deep_link, message, created_at, updated_at, expires_at)
       VALUES (?1, ?2, ?3, 'ROOM', 'PENDING', ?4, ?5, ?6, ?7, ?8, ?8, ?9)`,
    )
    .bind(id, senderId, receiverId, roomId, room.gameCode, deepLink, message?.trim().slice(0, 120) ?? null, now, expiresAt)
    .run();

  const senderName = ((await db.getProfile(database, senderId)) as { displayName?: string } | null)?.displayName ?? 'Một người chơi';
  await safeNotify(
    database,
    {
      userId: receiverId,
      type: 'ROOM_INVITE',
      title: 'Lời mời vào phòng',
      body: `${senderName} mời bạn vào bàn ${room.code}`,
      deepLink,
      payload: { dedupeKey: `room_inv:${id}`, invitationId: id, roomId, roomCode: room.code, gameCode: room.gameCode, senderId },
    },
    now,
  );

  return getInvitation(database, id, senderId);
}

export async function createGameInvitation(
  database: D1Database,
  senderId: string,
  receiverId: string,
  gameCode: string,
  now: number,
  message?: string,
) {
  await expireStale(database, now);
  if (senderId === receiverId) fail(400, 'SELF', 'Bạn không thể mời chính mình');
  await assertNotBlocked(database, senderId, receiverId);
  const receiver = await database
    .prepare("SELECT id FROM users WHERE id = ?1 AND deleted_at IS NULL AND account_type = 'REGISTERED'")
    .bind(receiverId)
    .first();
  if (!receiver) fail(404, 'USER_NOT_FOUND', 'Không tìm thấy người nhận');
  const game = await db.getGame(database, gameCode);
  if (!game?.enabled) fail(404, 'GAME_NOT_FOUND', 'Trò chơi không tồn tại hoặc đang tắt');

  await assertInviteQuota(database, senderId, receiverId, now);

  const id = newId('inv_');
  const expiresAt = now + INVITE_TTL_MS;
  const deepLink = `/play/?game=${encodeURIComponent(gameCode)}`;
  await database
    .prepare(
      `INSERT INTO invitations (id, sender_id, receiver_id, type, status, game_code, deep_link, message, created_at, updated_at, expires_at)
       VALUES (?1, ?2, ?3, 'GAME', 'PENDING', ?4, ?5, ?6, ?7, ?7, ?8)`,
    )
    .bind(id, senderId, receiverId, gameCode, deepLink, message?.trim().slice(0, 120) ?? null, now, expiresAt)
    .run();

  const senderName = ((await db.getProfile(database, senderId)) as { displayName?: string } | null)?.displayName ?? 'Một người chơi';
  await safeNotify(
    database,
    {
      userId: receiverId,
      type: 'GAME_INVITE',
      title: 'Lời mời chơi game',
      body: `${senderName} rủ bạn chơi ${String(game!.name ?? gameCode)}`,
      deepLink,
      payload: { dedupeKey: `game_inv:${id}`, invitationId: id, gameCode, senderId },
    },
    now,
  );

  return getInvitation(database, id, senderId);
}

/** Check if a user has a valid PENDING or ACCEPTED invitation for a given room (used for INVITE_ONLY rooms). */
export async function hasRoomInvitation(database: D1Database, roomId: string, userId: string, now: number): Promise<boolean> {
  try {
    const r = await database
      .prepare(
        `SELECT 1 FROM invitations
         WHERE room_id = ?1 AND receiver_id = ?2 AND type = 'ROOM'
           AND (status = 'ACCEPTED' OR (status = 'PENDING' AND expires_at > ?3))
         LIMIT 1`,
      )
      .bind(roomId, userId, now)
      .first();
    return Boolean(r);
  } catch {
    return false;
  }
}

async function getInvitation(database: D1Database, id: string, viewerId: string) {
  const row = await database
    .prepare(
      `SELECT i.id, i.sender_id AS senderId, i.receiver_id AS receiverId, i.type, i.status, i.room_id AS roomId,
              i.game_code AS gameCode, i.target_id AS targetId, i.deep_link AS deepLink, i.message,
              i.created_at AS createdAt, i.updated_at AS updatedAt, i.expires_at AS expiresAt, r.code AS roomCode
       FROM invitations i LEFT JOIN game_rooms r ON r.id = i.room_id WHERE i.id = ?1`,
    )
    .bind(id)
    .first<Record<string, unknown>>();
  if (!row || (row.senderId !== viewerId && row.receiverId !== viewerId)) fail(404, 'NOT_FOUND', 'Không tìm thấy lời mời');
  return row;
}

const INV_LIST_SQL = `
  SELECT i.id, i.sender_id AS senderId, i.receiver_id AS receiverId, i.type, i.status, i.room_id AS roomId,
         i.game_code AS gameCode, i.target_id AS targetId, i.deep_link AS deepLink, i.message,
         i.created_at AS createdAt, i.expires_at AS expiresAt, r.code AS roomCode,
         COALESCE(ps.display_name, us.username) AS senderName, COALESCE(pr.display_name, ur.username) AS receiverName
  FROM invitations i
  LEFT JOIN game_rooms r ON r.id = i.room_id
  LEFT JOIN users us ON us.id = i.sender_id LEFT JOIN user_profiles ps ON ps.user_id = i.sender_id
  LEFT JOIN users ur ON ur.id = i.receiver_id LEFT JOIN user_profiles pr ON pr.user_id = i.receiver_id
  WHERE i.REPLACE_COL = ?1 AND i.status IN ('PENDING', 'ACCEPTED')
  ORDER BY i.created_at DESC LIMIT 40`;

export async function listInvitations(database: D1Database, userId: string, box: 'incoming' | 'outgoing', now: number) {
  await expireStale(database, now);
  const col = box === 'incoming' ? 'receiver_id' : 'sender_id';
  const r = await database.prepare(INV_LIST_SQL.replace('REPLACE_COL', col)).bind(userId).all();
  return r.results;
}

export async function acceptInvitation(database: D1Database, userId: string, id: string, now: number) {
  await expireStale(database, now);
  const inv = need(
    await database
      .prepare('SELECT * FROM invitations WHERE id = ?1 AND receiver_id = ?2')
      .bind(id, userId)
      .first<{ id: string; sender_id: string; type: InvitationType; status: string; room_id: string | null; game_code: string | null; deep_link: string | null; expires_at: number }>(),
    404,
    'NOT_FOUND',
    'Không tìm thấy lời mời',
  );
  await assertNotBlocked(database, userId, inv.sender_id);
  if (inv.status !== 'PENDING') fail(400, 'INVALID_STATE', 'Lời mời không còn hiệu lực');
  if (inv.expires_at < now) {
    await database.prepare("UPDATE invitations SET status = 'EXPIRED', updated_at = ?2 WHERE id = ?1").bind(id, now).run();
    fail(400, 'EXPIRED', 'Lời mời đã hết hạn');
  }

  if (inv.type === 'ROOM') {
    const room = need(inv.room_id ? await db.getRoom(database, inv.room_id) : null, 400, 'ROOM_CLOSED', 'Phòng không còn mở');
    if (room.status !== 'WAITING' && room.status !== 'PLAYING') fail(400, 'ROOM_CLOSED', 'Phòng không còn mở');
    const players = await database
      .prepare('SELECT COUNT(*) AS n FROM room_players WHERE room_id = ?1 AND left_at IS NULL')
      .bind(room.id)
      .first<{ n: number }>();
    if ((players?.n ?? 0) >= room.maxPlayers) fail(400, 'ROOM_FULL', 'Phòng đã đủ người');
    await database.prepare("UPDATE invitations SET status = 'ACCEPTED', updated_at = ?2 WHERE id = ?1").bind(id, now).run();
    return { roomId: room.id, roomCode: room.code, gameCode: room.gameCode, deepLink: `/room/?id=${encodeURIComponent(room.id)}` };
  }

  await database.prepare("UPDATE invitations SET status = 'ACCEPTED', updated_at = ?2 WHERE id = ?1").bind(id, now).run();
  return {
    roomId: inv.room_id,
    roomCode: null,
    gameCode: inv.game_code,
    deepLink: inv.deep_link ?? (inv.game_code ? `/play/?game=${encodeURIComponent(inv.game_code)}` : '/'),
  };
}

export async function declineInvitation(database: D1Database, userId: string, id: string, now: number) {
  const r = await database
    .prepare("UPDATE invitations SET status = 'DECLINED', updated_at = ?3 WHERE id = ?1 AND receiver_id = ?2 AND status = 'PENDING'")
    .bind(id, userId, now)
    .run();
  if (!r.meta.changes) fail(404, 'NOT_FOUND', 'Không tìm thấy lời mời');
}

export async function cancelInvitation(database: D1Database, userId: string, id: string, now: number) {
  const r = await database
    .prepare("UPDATE invitations SET status = 'CANCELLED', updated_at = ?3 WHERE id = ?1 AND sender_id = ?2 AND status = 'PENDING'")
    .bind(id, userId, now)
    .run();
  if (!r.meta.changes) fail(404, 'NOT_FOUND', 'Không tìm thấy lời mời');
}
