import { getEngine } from '@gp/shared';
import type { Env } from '../../env';
import * as db from '../db';
import { fail, newId } from '../http';
import { safeNotify } from '../notifications';
import { assertNotBlocked } from '../social/blocks';
import { getUserSettings } from '../user-settings';

const DEFAULT_TTL_HOURS = 48;

async function expireChallenges(database: D1Database, now: number) {
  await database
    .prepare("UPDATE challenges SET status = 'EXPIRED', updated_at = ?1 WHERE status = 'PENDING' AND expires_at < ?1")
    .bind(now)
    .run();
}

export async function createChallenge(
  database: D1Database,
  challengerId: string,
  opponentId: string,
  gameCode: string,
  opts: { mode?: string; message?: string; expiresInHours?: number },
  now: number,
) {
  await expireChallenges(database, now);
  if (challengerId === opponentId) fail(400, 'SELF', 'Bạn không thể tự thách đấu chính mình');
  await assertNotBlocked(database, challengerId, opponentId);

  const opp = await database
    .prepare("SELECT id FROM users WHERE id = ?1 AND deleted_at IS NULL AND account_type = 'REGISTERED'")
    .bind(opponentId)
    .first();
  if (!opp) fail(404, 'USER_NOT_FOUND', 'Không tìm thấy đối thủ');

  const oppSettings = await getUserSettings(database, opponentId);
  if (!oppSettings.allowChallenges) fail(403, 'CHALLENGES_DISABLED', 'Người chơi này hiện không nhận lời thách đấu');

  const game = await db.getGame(database, gameCode);
  if (!game?.enabled || !getEngine(gameCode)) fail(404, 'GAME_NOT_FOUND', 'Trò chơi không tồn tại hoặc đang tắt');

  const activeCount = await database
    .prepare("SELECT COUNT(*) AS n FROM challenges WHERE challenger_id = ?1 AND status = 'PENDING'")
    .bind(challengerId)
    .first<{ n: number }>();
  if ((activeCount?.n ?? 0) >= 15) fail(429, 'TOO_MANY_CHALLENGES', 'Bạn đang có quá nhiều lời thách đấu chưa phản hồi');

  const id = newId('chl_');
  const ttlHours = Math.min(Math.max(opts.expiresInHours ?? DEFAULT_TTL_HOURS, 1), 168);
  const expiresAt = now + ttlHours * 3_600_000;
  const mode = (opts.mode ?? 'standard').slice(0, 32);
  const message = opts.message?.trim().slice(0, 140) || null;

  await database
    .prepare(
      `INSERT INTO challenges (id, challenger_id, opponent_id, game_code, mode, message, status, expires_at, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'PENDING', ?7, ?8, ?8)`,
    )
    .bind(id, challengerId, opponentId, gameCode, mode, message, expiresAt, now)
    .run();

  const sender = (await db.getProfile(database, challengerId)) as { displayName?: string } | null;
  await safeNotify(
    database,
    {
      userId: opponentId,
      type: 'CHALLENGE',
      title: 'Lời thách đấu mới!',
      body: `${sender?.displayName ?? 'Một người chơi'} thách đấu bạn chơi ${String(game!.name ?? gameCode)}`,
      deepLink: `/leaderboard/?tab=challenges&id=${encodeURIComponent(id)}`,
      payload: { dedupeKey: `challenge:${id}`, challengeId: id, gameCode, challengerId },
    },
    now,
  );

  return getChallenge(database, id, challengerId);
}

export async function getChallenge(database: D1Database, id: string, viewerId: string) {
  const row = await database
    .prepare(
      `SELECT c.id, c.challenger_id AS challengerId, c.opponent_id AS opponentId, c.game_code AS gameCode,
              c.mode, c.message, c.status, c.room_id AS roomId, c.match_id AS matchId, c.winner_user_id AS winnerUserId,
              c.expires_at AS expiresAt, c.created_at AS createdAt, c.updated_at AS updatedAt,
              COALESCE(pc.display_name, uc.username) AS challengerName,
              COALESCE(po.display_name, uo.username) AS opponentName,
              r.code AS roomCode
       FROM challenges c
       JOIN users uc ON uc.id = c.challenger_id LEFT JOIN user_profiles pc ON pc.user_id = uc.id
       JOIN users uo ON uo.id = c.opponent_id LEFT JOIN user_profiles po ON po.user_id = uo.id
       LEFT JOIN game_rooms r ON r.id = c.room_id
       WHERE c.id = ?1`,
    )
    .bind(id)
    .first<Record<string, unknown>>();
  if (!row || (row.challengerId !== viewerId && row.opponentId !== viewerId)) fail(404, 'CHALLENGE_NOT_FOUND', 'Không tìm thấy lời thách đấu');
  return row;
}

export async function listChallenges(database: D1Database, userId: string, now: number) {
  await expireChallenges(database, now);
  const r = await database
    .prepare(
      `SELECT c.id, c.challenger_id AS challengerId, c.opponent_id AS opponentId, c.game_code AS gameCode,
              c.mode, c.message, c.status, c.room_id AS roomId, c.match_id AS matchId, c.winner_user_id AS winnerUserId,
              c.expires_at AS expiresAt, c.created_at AS createdAt, c.updated_at AS updatedAt,
              COALESCE(pc.display_name, uc.username) AS challengerName,
              COALESCE(po.display_name, uo.username) AS opponentName,
              r.code AS roomCode
       FROM challenges c
       JOIN users uc ON uc.id = c.challenger_id LEFT JOIN user_profiles pc ON pc.user_id = uc.id
       JOIN users uo ON uo.id = c.opponent_id LEFT JOIN user_profiles po ON po.user_id = uo.id
       LEFT JOIN game_rooms r ON r.id = c.room_id
       WHERE c.challenger_id = ?1 OR c.opponent_id = ?1
       ORDER BY c.created_at DESC LIMIT 50`,
    )
    .bind(userId)
    .all<Record<string, unknown>>();

  const h2h = new Map<string, { opponentId: string; opponentName: string; wins: number; losses: number; total: number }>();
  for (const c of r.results) {
    if (c.status !== 'COMPLETED') continue;
    const isChallenger = c.challengerId === userId;
    const oppId = String(isChallenger ? c.opponentId : c.challengerId);
    const oppName = String(isChallenger ? c.opponentName : c.challengerName);
    const entry = h2h.get(oppId) ?? { opponentId: oppId, opponentName: oppName, wins: 0, losses: 0, total: 0 };
    entry.total++;
    if (c.winnerUserId === userId) entry.wins++;
    else if (c.winnerUserId === oppId) entry.losses++;
    h2h.set(oppId, entry);
  }

  return {
    items: r.results,
    headToHead: [...h2h.values()],
  };
}

export async function acceptChallenge(
  env: Env,
  user: { id: string; displayName: string },
  challengeId: string,
  createRoomFn: (
    env: Env,
    host: { id: string; displayName: string },
    gameCode: string,
    maxPlayers: number,
    now: number,
    requestId: string,
  ) => Promise<{ roomId: string; roomCode: string }>,
  now: number,
  requestId: string,
) {
  await expireChallenges(env.DB, now);
  const c = await env.DB
    .prepare('SELECT * FROM challenges WHERE id = ?1 AND opponent_id = ?2')
    .bind(challengeId, user.id)
    .first<{ id: string; challenger_id: string; game_code: string; status: string; expires_at: number }>();
  if (!c) fail(404, 'CHALLENGE_NOT_FOUND', 'Không tìm thấy lời thách đấu');
  await assertNotBlocked(env.DB, user.id, c!.challenger_id);
  if (c!.status !== 'PENDING') fail(409, 'INVALID_STATE', 'Lời thách đấu không còn ở trạng thái chờ');
  if (c!.expires_at < now) fail(400, 'EXPIRED', 'Lời thách đấu đã hết hạn');

  const engine = getEngine(c!.game_code);
  if (!engine) fail(404, 'GAME_NOT_FOUND', 'Trò chơi không còn hỗ trợ');
  const maxPlayers = Math.max(engine!.meta.minPlayers, 2);
  const room = await createRoomFn(env, user, c!.game_code, maxPlayers, now, requestId);

  await env.DB
    .prepare("UPDATE challenges SET status = 'ACCEPTED', room_id = ?2, updated_at = ?3 WHERE id = ?1")
    .bind(challengeId, room.roomId, now)
    .run();

  await safeNotify(
    env.DB,
    {
      userId: c!.challenger_id,
      type: 'CHALLENGE',
      title: 'Đối thủ đã nhận thách đấu!',
      body: `${user.displayName} đã chấp nhận thách đấu — bấm để vào phòng ${room.roomCode}`,
      deepLink: `/room/?id=${encodeURIComponent(room.roomId)}`,
      payload: { dedupeKey: `challenge_acc:${challengeId}`, challengeId, roomId: room.roomId, roomCode: room.roomCode },
    },
    now,
  );

  return { challengeId, roomId: room.roomId, roomCode: room.roomCode, gameCode: c!.game_code };
}

export async function declineChallenge(database: D1Database, userId: string, challengeId: string, now: number) {
  const r = await database
    .prepare("UPDATE challenges SET status = 'DECLINED', updated_at = ?3 WHERE id = ?1 AND opponent_id = ?2 AND status = 'PENDING'")
    .bind(challengeId, userId, now)
    .run();
  if (!r.meta.changes) fail(404, 'CHALLENGE_NOT_FOUND', 'Không tìm thấy lời thách đấu');
}

export async function cancelChallenge(database: D1Database, userId: string, challengeId: string, now: number) {
  const r = await database
    .prepare("UPDATE challenges SET status = 'CANCELLED', updated_at = ?3 WHERE id = ?1 AND challenger_id = ?2 AND status = 'PENDING'")
    .bind(challengeId, userId, now)
    .run();
  if (!r.meta.changes) fail(404, 'CHALLENGE_NOT_FOUND', 'Không tìm thấy lời thách đấu');
}

/** Called from commitResult when a match finishes inside a challenge room. */
export async function recordChallengeOutcome(
  database: D1Database,
  roomId: string,
  matchId: string,
  winnerUserId: string | null,
  now: number,
): Promise<void> {
  try {
    await database
      .prepare(
        `UPDATE challenges SET status = 'COMPLETED', match_id = ?2, winner_user_id = ?3, updated_at = ?4
         WHERE room_id = ?1 AND status = 'ACCEPTED'`,
      )
      .bind(roomId, matchId, winnerUserId, now)
      .run();
  } catch {
    /* best effort */
  }
}
