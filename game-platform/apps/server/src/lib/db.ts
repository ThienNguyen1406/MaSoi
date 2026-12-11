/** D1 repository functions (prepared statements only). Times are epoch ms. */
export interface SessionUser {
  sessionId: string;
  expiresAt: number;
  id: string;
  username: string;
  accountType: 'REGISTERED' | 'GUEST';
  role: 'USER' | 'ADMIN';
  displayName: string;
  avatarKey: string | null;
}

export const isUniqueError = (e: unknown): boolean => /UNIQUE/i.test(String((e as Error)?.message ?? e));

export const findSessionUser = (db: D1Database, tokenHash: string, now: number) =>
  db
    .prepare(
      `SELECT s.id AS sessionId, s.expires_at AS expiresAt, u.id, u.username, u.account_type AS accountType, u.role,
              COALESCE(p.display_name, u.username) AS displayName, p.avatar_key AS avatarKey
       FROM user_sessions s JOIN users u ON u.id = s.user_id LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE s.refresh_token_hash = ?1 AND s.revoked_at IS NULL AND s.expires_at > ?2 AND u.deleted_at IS NULL`,
    )
    .bind(tokenHash, now)
    .first<SessionUser>();

export const touchSession = (db: D1Database, sessionId: string, expiresAt: number, now: number) =>
  db.prepare('UPDATE user_sessions SET expires_at = ?2, last_used_at = ?3 WHERE id = ?1').bind(sessionId, expiresAt, now).run();

export const insertSession = (db: D1Database, id: string, userId: string, tokenHash: string, expiresAt: number, now: number) =>
  db
    .prepare('INSERT INTO user_sessions (id, user_id, refresh_token_hash, expires_at, created_at, last_used_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)')
    .bind(id, userId, tokenHash, expiresAt, now);

export const rotateSession = (db: D1Database, sessionId: string, tokenHash: string, expiresAt: number, now: number) =>
  db
    .prepare('UPDATE user_sessions SET refresh_token_hash = ?2, expires_at = ?3, last_used_at = ?4 WHERE id = ?1 AND revoked_at IS NULL')
    .bind(sessionId, tokenHash, expiresAt, now)
    .run();

export const revokeSession = (db: D1Database, sessionId: string, now: number) =>
  db.prepare('UPDATE user_sessions SET revoked_at = ?2 WHERE id = ?1 AND revoked_at IS NULL').bind(sessionId, now).run();

export const revokeUserSessions = (db: D1Database, userId: string, now: number) =>
  db.prepare('UPDATE user_sessions SET revoked_at = ?2 WHERE user_id = ?1 AND revoked_at IS NULL').bind(userId, now);

/** Soft-delete: hides the user and revokes every session. */
export function softDeleteUser(db: D1Database, userId: string, now: number): D1PreparedStatement[] {
  return [
    revokeUserSessions(db, userId, now),
    db.prepare('UPDATE users SET deleted_at = ?2, updated_at = ?2 WHERE id = ?1 AND deleted_at IS NULL').bind(userId, now),
  ];
}

const purgeGuestSessions = (db: D1Database, now: number, expiredOnly: boolean) =>
  expiredOnly
    ? db.prepare(
        `UPDATE user_sessions SET revoked_at = ?1 WHERE revoked_at IS NULL AND user_id IN (
           SELECT u.id FROM users u JOIN guest_accounts g ON g.user_id = u.id
           WHERE u.account_type = 'GUEST' AND u.deleted_at IS NULL AND g.linked_at IS NULL AND g.guest_expires_at < ?1)`,
      ).bind(now)
    : db.prepare(
        `UPDATE user_sessions SET revoked_at = ?1 WHERE revoked_at IS NULL AND user_id IN (
           SELECT id FROM users WHERE account_type = 'GUEST' AND deleted_at IS NULL)`,
      ).bind(now);

const markGuestsDeleted = (db: D1Database, now: number, expiredOnly: boolean) =>
  expiredOnly
    ? db.prepare(
        `UPDATE users SET deleted_at = ?1, updated_at = ?1 WHERE account_type = 'GUEST' AND deleted_at IS NULL AND id IN (
           SELECT user_id FROM guest_accounts WHERE linked_at IS NULL AND guest_expires_at < ?1)`,
      ).bind(now)
    : db.prepare("UPDATE users SET deleted_at = ?1, updated_at = ?1 WHERE account_type = 'GUEST' AND deleted_at IS NULL").bind(now);

/** Bulk soft-delete guest rows (optionally only past guest_expires_at). Returns users updated. */
export async function purgeGuestUsers(db: D1Database, now: number, expiredOnly: boolean): Promise<number> {
  await purgeGuestSessions(db, now, expiredOnly).run();
  const r = await markGuestsDeleted(db, now, expiredOnly).run();
  return r.meta.changes ?? 0;
}

export const findUserForLogin = (db: D1Database, username: string) =>
  db
    .prepare("SELECT id, password_hash AS passwordHash FROM users WHERE username = ?1 AND deleted_at IS NULL AND account_type = 'REGISTERED'")
    .bind(username)
    .first<{ id: string; passwordHash: string | null }>();

export const findUserById = (db: D1Database, id: string) =>
  db
    .prepare(
      `SELECT u.id, u.username, u.email, u.account_type AS accountType, u.role, u.password_hash AS passwordHash,
              COALESCE(p.display_name, u.username) AS displayName, p.avatar_key AS avatarKey, p.bio
       FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?1 AND u.deleted_at IS NULL`,
    )
    .bind(id)
    .first<{
      id: string; username: string; email: string | null; accountType: 'REGISTERED' | 'GUEST'; role: 'USER' | 'ADMIN';
      passwordHash: string | null; displayName: string; avatarKey: string | null; bio: string | null;
    }>();

export function insertUser(
  db: D1Database,
  u: { id: string; username: string; email?: string | null; passwordHash: string | null; accountType: 'REGISTERED' | 'GUEST'; displayName: string },
  now: number,
): D1PreparedStatement[] {
  return [
    db
      .prepare('INSERT INTO users (id, username, email, password_hash, account_type, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)')
      .bind(u.id, u.username, u.email ?? null, u.passwordHash, u.accountType, now),
    db.prepare('INSERT INTO user_profiles (user_id, display_name, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)').bind(u.id, u.displayName, now),
  ];
}

export const insertGuest = (db: D1Database, userId: string, expiresAt: number, now: number) =>
  db.prepare('INSERT INTO guest_accounts (user_id, guest_expires_at, created_at) VALUES (?1, ?2, ?3)').bind(userId, expiresAt, now);

export function linkGuest(db: D1Database, userId: string, username: string, passwordHash: string, displayName: string | undefined, now: number, email?: string) {
  const stmts = [
    db
      .prepare("UPDATE users SET username = ?2, password_hash = ?3, account_type = 'REGISTERED', email = COALESCE(?5, email), updated_at = ?4 WHERE id = ?1 AND account_type = 'GUEST'")
      .bind(userId, username, passwordHash, now, email ?? null),
    db.prepare('UPDATE guest_accounts SET linked_at = ?2 WHERE user_id = ?1').bind(userId, now),
  ];
  if (displayName) stmts.push(db.prepare('UPDATE user_profiles SET display_name = ?2, updated_at = ?3 WHERE user_id = ?1').bind(userId, displayName, now));
  return db.batch(stmts);
}

/** Active ban: started, and open-ended or not yet over. */
export const activeBan = (db: D1Database, userId: string, now: number) =>
  db
    .prepare('SELECT id, reason, ends_at AS endsAt FROM user_bans WHERE user_id = ?1 AND starts_at <= ?2 AND (ends_at IS NULL OR ends_at > ?2) LIMIT 1')
    .bind(userId, now)
    .first<{ id: string; reason: string; endsAt: number | null }>();

// ---- games ----
const GAME_COLS = 'code, name, description, min_players AS minPlayers, max_players AS maxPlayers, rules_version AS rulesVersion, enabled';
export const listGames = (db: D1Database) =>
  db.prepare(`SELECT ${GAME_COLS} FROM games WHERE enabled = 1 ORDER BY sort_order`).all<Record<string, unknown>>();
export const getGame = (db: D1Database, code: string) =>
  db.prepare(`SELECT ${GAME_COLS} FROM games WHERE code = ?1`).bind(code).first<{ code: string; enabled: number } & Record<string, unknown>>();
export const setGameEnabled = (db: D1Database, code: string, enabled: boolean, now: number) =>
  db.prepare('UPDATE games SET enabled = ?2, updated_at = ?3 WHERE code = ?1').bind(code, enabled ? 1 : 0, now);

// ---- rooms ----
export interface RoomRow {
  id: string;
  code: string;
  gameCode: string;
  hostUserId: string;
  visibility: string;
  accessMode: 'PUBLIC' | 'PRIVATE' | 'FRIENDS_ONLY' | 'INVITE_ONLY';
  passwordHash: string | null;
  status: string;
  maxPlayers: number;
  expiresAt: number | null;
}
const ROOM_COLS =
  "id, code, game_code AS gameCode, host_user_id AS hostUserId, visibility, COALESCE(access_mode, visibility) AS accessMode, password_hash AS passwordHash, status, max_players AS maxPlayers, expires_at AS expiresAt";
export const getRoom = (db: D1Database, id: string) => db.prepare(`SELECT ${ROOM_COLS} FROM game_rooms WHERE id = ?1`).bind(id).first<RoomRow>();
export const getRoomByCode = (db: D1Database, code: string) =>
  db.prepare(`SELECT ${ROOM_COLS} FROM game_rooms WHERE code = ?1`).bind(code).first<RoomRow>();

/** shortcut: WAITING rooms past expires_at count as gone even if the DO never flipped their status. */
export const countHostedRooms = async (db: D1Database, userId: string, now: number) =>
  (await db
    .prepare("SELECT COUNT(*) AS n FROM game_rooms WHERE host_user_id = ?1 AND (status = 'PLAYING' OR (status = 'WAITING' AND expires_at > ?2))")
    .bind(userId, now)
    .first<{ n: number }>())?.n ?? 0;

export const insertRoom = (
  db: D1Database,
  r: {
    id: string;
    code: string;
    gameCode: string;
    hostUserId: string;
    visibility: string;
    accessMode?: string;
    passwordHash?: string | null;
    maxPlayers: number;
    settings: unknown;
    expiresAt: number;
  },
  now: number,
) =>
  db
    .prepare(
      `INSERT INTO game_rooms (id, code, game_code, host_user_id, visibility, access_mode, password_hash, status, max_players, player_count, settings_json, do_name, created_at, updated_at, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'WAITING', ?8, 0, ?9, ?1, ?10, ?10, ?11)`,
    )
    .bind(
      r.id,
      r.code,
      r.gameCode,
      r.hostUserId,
      r.visibility,
      r.accessMode ?? r.visibility,
      r.passwordHash ?? null,
      r.maxPlayers,
      JSON.stringify(r.settings),
      now,
      r.expiresAt,
    )
    .run();

export const setRoomStatus = (db: D1Database, id: string, status: string, now: number) =>
  db.prepare('UPDATE game_rooms SET status = ?2, updated_at = ?3 WHERE id = ?1').bind(id, status, now).run();

export const updateRoomSettings = (db: D1Database, id: string, settings: unknown, maxPlayers: number, now: number) =>
  db.prepare('UPDATE game_rooms SET settings_json = ?2, max_players = ?3, updated_at = ?4 WHERE id = ?1').bind(id, JSON.stringify(settings), maxPlayers, now).run();

export const listPublicRooms = (db: D1Database, gameCode: string | null, before: { t: number; id: string }, now: number, limit: number) =>
  db
    .prepare(
      `SELECT r.id AS roomId, r.code AS roomCode, r.game_code AS gameCode, r.status,
              COALESCE(r.access_mode, r.visibility) AS accessMode,
              CASE WHEN r.password_hash IS NOT NULL THEN 1 ELSE 0 END AS hasPassword,
              r.player_count AS playerCount, r.max_players AS maxPlayers,
              r.host_user_id AS hostUserId,
              COALESCE(p.display_name, '') AS hostName, r.created_at AS createdAt
       FROM game_rooms r LEFT JOIN user_profiles p ON p.user_id = r.host_user_id
       WHERE r.status IN ('WAITING', 'PLAYING') AND COALESCE(r.access_mode, r.visibility) = 'PUBLIC'
         AND (r.status = 'PLAYING' OR r.expires_at > ?1)
         AND (?2 IS NULL OR r.game_code = ?2)
         AND (r.created_at < ?3 OR (r.created_at = ?3 AND r.id < ?4))
       ORDER BY CASE WHEN r.status = 'WAITING' THEN 0 ELSE 1 END, r.created_at DESC, r.id DESC LIMIT ?5`,
    )
    .bind(now, gameCode, before.t, before.id, limit)
    .all<{ roomId: string; createdAt: number } & Record<string, unknown>>();

/** Browse rooms visible to a signed-in user: PUBLIC rooms + FRIENDS_ONLY rooms hosted by friends/self, excluding blocked hosts. */
export const listBrowseRooms = (
  db: D1Database,
  viewerId: string,
  gameCode: string | null,
  accessFilter: 'ALL' | 'PUBLIC' | 'FRIENDS_ONLY',
  before: { t: number; id: string },
  now: number,
  limit: number,
) =>
  db
    .prepare(
      `SELECT r.id AS roomId, r.code AS roomCode, r.game_code AS gameCode, r.status,
              COALESCE(r.access_mode, r.visibility) AS accessMode,
              CASE WHEN r.password_hash IS NOT NULL THEN 1 ELSE 0 END AS hasPassword,
              r.player_count AS playerCount, r.max_players AS maxPlayers,
              r.host_user_id AS hostUserId,
              COALESCE(p.display_name, '') AS hostName, r.created_at AS createdAt
       FROM game_rooms r LEFT JOIN user_profiles p ON p.user_id = r.host_user_id
       WHERE r.status IN ('WAITING', 'PLAYING')
         AND (r.status = 'PLAYING' OR r.expires_at > ?1)
         AND (?2 IS NULL OR r.game_code = ?2)
         AND NOT EXISTS (
           SELECT 1 FROM user_blocks b
           WHERE (b.blocker_id = ?3 AND b.blocked_id = r.host_user_id) OR (b.blocker_id = r.host_user_id AND b.blocked_id = ?3)
         )
         AND (
           (?4 IN ('ALL', 'PUBLIC') AND COALESCE(r.access_mode, r.visibility) = 'PUBLIC')
           OR (
             ?4 IN ('ALL', 'FRIENDS_ONLY') AND COALESCE(r.access_mode, r.visibility) = 'FRIENDS_ONLY'
             AND (
               r.host_user_id = ?3
               OR EXISTS (
                 SELECT 1 FROM friendships f
                 WHERE f.status = 'ACCEPTED'
                   AND ((f.user_a = ?3 AND f.user_b = r.host_user_id) OR (f.user_b = ?3 AND f.user_a = r.host_user_id))
               )
             )
           )
         )
         AND (r.created_at < ?5 OR (r.created_at = ?5 AND r.id < ?6))
       ORDER BY CASE WHEN r.status = 'WAITING' THEN 0 ELSE 1 END, r.created_at DESC, r.id DESC LIMIT ?7`,
    )
    .bind(now, gameCode, viewerId, accessFilter, before.t, before.id, limit)
    .all<{ roomId: string; createdAt: number } & Record<string, unknown>>();

/** Active WAITING/PLAYING rooms the user is currently seated in (for Home "Continue Playing"). */
export const listUserActiveRooms = (db: D1Database, userId: string, now: number) =>
  db
    .prepare(
      `SELECT r.id AS roomId, r.code AS roomCode, r.game_code AS gameCode, r.status,
              r.player_count AS playerCount, r.max_players AS maxPlayers,
              COALESCE(p.display_name, '') AS hostName, r.updated_at AS updatedAt
       FROM room_players rp
       JOIN game_rooms r ON r.id = rp.room_id
       LEFT JOIN user_profiles p ON p.user_id = r.host_user_id
       WHERE rp.user_id = ?1 AND rp.left_at IS NULL
         AND r.status IN ('WAITING', 'PLAYING')
         AND (r.status = 'PLAYING' OR r.expires_at > ?2)
       ORDER BY r.updated_at DESC LIMIT 4`,
    )
    .bind(userId, now)
    .all<{ roomId: string; roomCode: string; gameCode: string; status: string; playerCount: number; maxPlayers: number; hostName: string; updatedAt: number }>();

export const recordRecentGame = async (db: D1Database, userId: string, gameCode: string, now: number) => {
  try {
    await db
      .prepare(
        `INSERT INTO recent_games (user_id, game_code, play_count, last_played_at) VALUES (?1, ?2, 1, ?3)
         ON CONFLICT(user_id, game_code) DO UPDATE SET play_count = play_count + 1, last_played_at = ?3`,
      )
      .bind(userId, gameCode, now)
      .run();
  } catch {
    /* best effort */
  }
};

// ---- matches / stats ----
export const listMyMatches = (db: D1Database, userId: string, before: { t: number; id: string }, limit: number) =>
  db
    .prepare(
      `SELECT m.id AS matchId, m.game_code AS gameCode, m.status, m.started_at AS startedAt, m.finished_at AS finishedAt,
              m.winner_user_id AS winnerUserId, mp.seat_no AS seatNo, mp.outcome, mp.score, m.created_at AS createdAt
       FROM match_players mp JOIN matches m ON m.id = mp.match_id
       WHERE mp.user_id = ?1 AND (m.created_at < ?2 OR (m.created_at = ?2 AND m.id < ?3))
       ORDER BY m.created_at DESC, m.id DESC LIMIT ?4`,
    )
    .bind(userId, before.t, before.id, limit)
    .all<{ matchId: string; createdAt: number } & Record<string, unknown>>();

export const getMatch = (db: D1Database, id: string) =>
  db
    .prepare(
      `SELECT id AS matchId, room_id AS roomId, game_code AS gameCode, status, rules_version AS rulesVersion, started_at AS startedAt,
              finished_at AS finishedAt, winner_user_id AS winnerUserId, result_json AS resultJson FROM matches WHERE id = ?1`,
    )
    .bind(id)
    .first<{ finishedAt: number | null; resultJson: string | null } & Record<string, unknown>>();

export const getMatchPlayers = (db: D1Database, matchId: string) =>
  db
    .prepare(
      `SELECT mp.user_id AS userId, COALESCE(p.display_name, '') AS displayName, mp.seat_no AS seatNo, mp.outcome, mp.score
       FROM match_players mp LEFT JOIN user_profiles p ON p.user_id = mp.user_id WHERE mp.match_id = ?1 ORDER BY mp.seat_no`,
    )
    .bind(matchId)
    .all<{ userId: string } & Record<string, unknown>>();

export const getProfile = (db: D1Database, id: string) =>
  db
    .prepare(
      `SELECT u.id, u.username, u.account_type AS accountType, p.display_name AS displayName, p.avatar_key AS avatarKey, p.bio, u.created_at AS createdAt
       FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?1 AND u.deleted_at IS NULL`,
    )
    .bind(id)
    .first();

export const getStatistics = (db: D1Database, userId: string) =>
  db
    .prepare('SELECT game_code AS gameCode, games_played AS gamesPlayed, wins, losses, draws, rating FROM user_statistics WHERE user_id = ?1 ORDER BY game_code')
    .bind(userId)
    .all();

export const leaderboard = (db: D1Database, gameCode: string, limit = 50) =>
  db
    .prepare(
      `SELECT s.user_id AS userId, COALESCE(p.display_name, u.username) AS displayName, s.games_played AS gamesPlayed, s.wins, s.losses, s.draws, s.rating
       FROM user_statistics s JOIN users u ON u.id = s.user_id LEFT JOIN user_profiles p ON p.user_id = s.user_id
       WHERE s.game_code = ?1 AND u.account_type = 'REGISTERED' AND u.deleted_at IS NULL
       ORDER BY s.wins DESC, s.games_played DESC LIMIT ?2`,
    )
    .bind(gameCode, limit)
    .all();

// ---- reports / admin ----
export const insertReport = (
  db: D1Database,
  r: { id: string; reporterId: string; targetUserId?: string; roomId?: string; category: string; description?: string },
  now: number,
) =>
  db
    .prepare("INSERT INTO reports (id, reporter_user_id, target_user_id, room_id, category, description, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'OPEN', ?7)")
    .bind(r.id, r.reporterId, r.targetUserId ?? null, r.roomId ?? null, r.category, r.description ?? null, now)
    .run();

export const listReports = (db: D1Database, status: string | null, limit = 100) =>
  db
    .prepare(
      `SELECT id, reporter_user_id AS reporterUserId, target_user_id AS targetUserId, room_id AS roomId, category, description, status,
              created_at AS createdAt, resolved_at AS resolvedAt, resolver_user_id AS resolverUserId
       FROM reports WHERE (?1 IS NULL OR status = ?1) ORDER BY created_at DESC LIMIT ?2`,
    )
    .bind(status, limit)
    .all();

export const updateReportStatus = (db: D1Database, id: string, status: string, actorId: string, now: number) =>
  status === 'OPEN'
    ? db.prepare("UPDATE reports SET status = 'OPEN', resolved_at = NULL, resolver_user_id = NULL WHERE id = ?1").bind(id)
    : db.prepare('UPDATE reports SET status = ?2, resolved_at = ?3, resolver_user_id = ?4 WHERE id = ?1').bind(id, status, now, actorId);

export const insertBan = (db: D1Database, b: { id: string; userId: string; reason: string; endsAt: number | null; createdBy: string }, now: number) =>
  db
    .prepare('INSERT INTO user_bans (id, user_id, reason, starts_at, ends_at, created_by, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?4)')
    .bind(b.id, b.userId, b.reason, now, b.endsAt, b.createdBy);

export const endBans = (db: D1Database, userId: string, now: number) =>
  db.prepare('UPDATE user_bans SET ends_at = ?2 WHERE user_id = ?1 AND starts_at <= ?2 AND (ends_at IS NULL OR ends_at > ?2)').bind(userId, now);

export const audit = (db: D1Database, id: string, actorId: string, action: string, targetType: string, targetId: string, metadata: unknown, now: number) =>
  db
    .prepare('INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
    .bind(id, actorId, action, targetType, targetId, JSON.stringify(metadata ?? {}), now);

export async function metricsSummary(db: D1Database, now: number) {
  const q = (sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args);
  const rows = await db.batch<{ n: number }>([
    q("SELECT COUNT(*) AS n FROM users WHERE account_type = 'REGISTERED' AND deleted_at IS NULL"),
    q("SELECT COUNT(*) AS n FROM users WHERE account_type = 'GUEST' AND deleted_at IS NULL"),
    q("SELECT COUNT(*) AS n FROM game_rooms WHERE status = 'PLAYING' OR (status = 'WAITING' AND expires_at > ?1)", now),
    q("SELECT COUNT(*) AS n FROM matches WHERE status = 'FINISHED'"),
    q("SELECT COUNT(*) AS n FROM reports WHERE status = 'OPEN'"),
    q('SELECT COUNT(*) AS n FROM user_bans WHERE starts_at <= ?1 AND (ends_at IS NULL OR ends_at > ?1)', now),
  ]);
  const n = (i: number) => rows[i]?.results[0]?.n ?? 0;
  return { registeredUsers: n(0), guestUsers: n(1), activeRooms: n(2), finishedMatches: n(3), openReports: n(4), activeBans: n(5) };
}

/** Prefix search for registered players (social add-friend). */
export const searchUsers = (db: D1Database, needle: string, excludeUserId: string, limit = 12) =>
  db
    .prepare(
      `SELECT u.id AS userId, u.username, COALESCE(p.display_name, u.username) AS displayName, p.avatar_key AS avatarKey
       FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.deleted_at IS NULL AND u.account_type = 'REGISTERED' AND u.id <> ?2
         AND NOT EXISTS (
           SELECT 1 FROM user_blocks b
           WHERE (b.blocker_id = ?2 AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?2)
         )
         AND (u.username LIKE ?1 ESCAPE '!' COLLATE NOCASE OR p.display_name LIKE ?1 ESCAPE '!')
       ORDER BY u.username LIMIT ?3`,
    )
    .bind(`%${needle.replace(/[!%_]/g, '!$&')}%`, excludeUserId, limit)
    .all<{ userId: string; username: string; displayName: string; avatarKey: string | null }>();

// ---- admin dashboard reads (bounded, keyset-paged where unbounded) ----
export const adminListGames = (db: D1Database) =>
  db.prepare(`SELECT ${GAME_COLS} FROM games ORDER BY sort_order, code`).all<Record<string, unknown>>();

export const adminListUsers = (db: D1Database, q: string | null, before: { t: number; id: string }, now: number, limit: number) =>
  db
    .prepare(
      `SELECT u.id, u.username, COALESCE(p.display_name, '') AS displayName, u.account_type AS accountType, u.email, u.role, p.avatar_key AS avatarKey, u.created_at AS createdAt,
              EXISTS (SELECT 1 FROM user_bans b WHERE b.user_id = u.id AND b.starts_at <= ?2 AND (b.ends_at IS NULL OR b.ends_at > ?2)) AS banned
       FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.deleted_at IS NULL AND (?1 IS NULL OR u.username LIKE ?1 ESCAPE '!' OR p.display_name LIKE ?1 ESCAPE '!')
         AND (u.created_at < ?3 OR (u.created_at = ?3 AND u.id < ?4))
       ORDER BY u.created_at DESC, u.id DESC LIMIT ?5`,
    )
    .bind(q === null ? null : `%${q.replace(/[!%_]/g, '!$&')}%`, now, before.t, before.id, limit)
    .all<{ id: string; createdAt: number } & Record<string, unknown>>();

export const adminListActiveRooms = (db: D1Database, now: number, limit = 100) =>
  db
    .prepare(
      `SELECT r.id AS roomId, r.code AS roomCode, r.game_code AS gameCode, r.visibility, r.status, r.player_count AS playerCount,
              r.max_players AS maxPlayers, COALESCE(p.display_name, '') AS hostName, r.created_at AS createdAt
       FROM game_rooms r LEFT JOIN user_profiles p ON p.user_id = r.host_user_id
       WHERE r.status = 'PLAYING' OR (r.status = 'WAITING' AND r.expires_at > ?1)
       ORDER BY r.created_at DESC LIMIT ?2`,
    )
    .bind(now, limit)
    .all();

export const adminListMatches = (db: D1Database, before: { t: number; id: string }, limit: number) =>
  db
    .prepare(
      `SELECT m.id AS matchId, m.game_code AS gameCode, m.status, m.started_at AS startedAt, m.finished_at AS finishedAt,
              COALESCE(w.display_name, '') AS winnerName, (SELECT COUNT(*) FROM match_players mp WHERE mp.match_id = m.id) AS playerCount,
              m.created_at AS createdAt
       FROM matches m LEFT JOIN user_profiles w ON w.user_id = m.winner_user_id
       WHERE m.created_at < ?1 OR (m.created_at = ?1 AND m.id < ?2)
       ORDER BY m.created_at DESC, m.id DESC LIMIT ?3`,
    )
    .bind(before.t, before.id, limit)
    .all<{ matchId: string; createdAt: number } & Record<string, unknown>>();

// ---- password resets ----
export const findUserForReset = (db: D1Database, login: string) =>
  db
    .prepare(
      `SELECT u.id, u.email, COALESCE(p.display_name, u.username) AS displayName FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE (u.username = ?1 OR u.email = ?1) AND u.account_type = 'REGISTERED' AND u.deleted_at IS NULL LIMIT 1`,
    )
    .bind(login)
    .first<{ id: string; email: string | null; displayName: string }>();

export const findUserContact = (db: D1Database, id: string) =>
  db
    .prepare(
      `SELECT u.id, u.email, u.account_type AS accountType, COALESCE(p.display_name, u.username) AS displayName
       FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?1 AND u.deleted_at IS NULL`,
    )
    .bind(id)
    .first<{ id: string; email: string | null; accountType: string; displayName: string }>();

export const countRecentResets = async (db: D1Database, userId: string, since: number) =>
  (await db.prepare('SELECT COUNT(*) AS n FROM password_resets WHERE user_id = ?1 AND created_at > ?2').bind(userId, since).first<{ n: number }>())?.n ?? 0;

export const insertPasswordReset = (db: D1Database, r: { id: string; userId: string; tokenHash: string; expiresAt: number; createdBy: string | null }, now: number) =>
  db
    .prepare('INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_by, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(r.id, r.userId, r.tokenHash, r.expiresAt, r.createdBy, now);

/** Older unused links stop working once a new one is issued or one is used. */
export const invalidateResets = (db: D1Database, userId: string, now: number) =>
  db.prepare('UPDATE password_resets SET used_at = ?2 WHERE user_id = ?1 AND used_at IS NULL').bind(userId, now);

/** Atomically marks a valid token used; returns its user, or null if unknown, used or expired. */
export const consumePasswordReset = (db: D1Database, tokenHash: string, now: number) =>
  db
    .prepare('UPDATE password_resets SET used_at = ?2 WHERE token_hash = ?1 AND used_at IS NULL AND expires_at > ?2 RETURNING user_id AS userId')
    .bind(tokenHash, now)
    .first<{ userId: string }>();

export const setPassword = (db: D1Database, userId: string, passwordHash: string, now: number) =>
  db.prepare("UPDATE users SET password_hash = ?2, updated_at = ?3 WHERE id = ?1 AND account_type = 'REGISTERED'").bind(userId, passwordHash, now);

// ---- own profile ----
/** COALESCE keeps fields the caller left out; bio '' clears it. */
export const updateProfile = (db: D1Database, userId: string, p: { displayName?: string; bio?: string }, now: number) =>
  db
    .prepare("UPDATE user_profiles SET display_name = COALESCE(?2, display_name), bio = CASE WHEN ?3 IS NULL THEN bio ELSE NULLIF(?3, '') END, updated_at = ?4 WHERE user_id = ?1")
    .bind(userId, p.displayName ?? null, p.bio ?? null, now);

export const setEmail = (db: D1Database, userId: string, email: string | null, now: number) =>
  db.prepare("UPDATE users SET email = ?2, updated_at = ?3 WHERE id = ?1 AND account_type = 'REGISTERED'").bind(userId, email, now);

export const setAvatarKey = (db: D1Database, userId: string, key: string | null, now: number) =>
  db.prepare('UPDATE user_profiles SET avatar_key = ?2, updated_at = ?3 WHERE user_id = ?1').bind(userId, key, now);

export const putAvatarImage = (db: D1Database, key: string, userId: string, type: string, data: Uint8Array, now: number) =>
  db.prepare('INSERT INTO avatar_images (key, user_id, content_type, data, created_at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(key, userId, type, data, now);

export const deleteAvatarImage = (db: D1Database, key: string) => db.prepare('DELETE FROM avatar_images WHERE key = ?1').bind(key);

export const getAvatarImage = (db: D1Database, key: string) =>
  db.prepare('SELECT content_type AS type, data FROM avatar_images WHERE key = ?1').bind(key).first<{ type: string; data: ArrayBuffer | number[] }>();

export const revokeOtherSessions = (db: D1Database, userId: string, keepSessionId: string, now: number) =>
  db.prepare('UPDATE user_sessions SET revoked_at = ?3 WHERE user_id = ?1 AND id <> ?2 AND revoked_at IS NULL').bind(userId, keepSessionId, now);
