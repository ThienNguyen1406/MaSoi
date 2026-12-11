export type PresenceStatus = 'ONLINE' | 'IN_GAME' | 'IN_ROOM' | 'AWAY' | 'OFFLINE';

const AWAY_MS = 65_000;
const STALE_MS = 135_000;

export interface PresenceEntry {
  status: PresenceStatus;
  gameCode: string | null;
  roomId: string | null;
  roomCode: string | null;
  joinable: boolean;
  updatedAt: number;
}

function effectiveStatus(row: { status: string; updatedAt: number }, now: number): PresenceStatus {
  const age = now - row.updatedAt;
  if (age > STALE_MS) return 'OFFLINE';
  if (row.status === 'OFFLINE') return 'OFFLINE';
  if (row.status === 'IN_GAME' || row.status === 'IN_ROOM') return row.status as PresenceStatus;
  if (row.status === 'AWAY' || age > AWAY_MS) return 'AWAY';
  if (row.status === 'ONLINE') return 'ONLINE';
  return 'OFFLINE';
}

export async function heartbeat(
  db: D1Database,
  userId: string,
  patch: { status?: PresenceStatus; gameCode?: string | null; roomId?: string | null },
  now: number,
): Promise<void> {
  const status: PresenceStatus = patch.status ?? 'ONLINE';
  await db
    .prepare(
      `INSERT INTO user_presence (user_id, status, game_code, room_id, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(user_id) DO UPDATE SET status = ?2, game_code = ?3, room_id = ?4, updated_at = ?5`,
    )
    .bind(userId, status, patch.gameCode ?? null, patch.roomId ?? null, now)
    .run();
}

/** Safe room-triggered presence update (ignores missing table in isolated unit tests). */
export async function setRoomPresence(
  db: D1Database,
  userId: string,
  status: PresenceStatus,
  gameCode: string | null,
  roomId: string | null,
  now: number,
): Promise<void> {
  try {
    await heartbeat(db, userId, { status, gameCode, roomId }, now);
  } catch {
    /* best effort */
  }
}

/**
 * Fetch presence for a list of friends, strictly respecting privacy settings and room visibility.
 * Never reveals roomId/roomCode for PRIVATE/INVITE_ONLY rooms or when user disabled show_current_room.
 */
export async function getPresenceMap(db: D1Database, userIds: string[], now: number): Promise<Record<string, PresenceEntry>> {
  const out: Record<string, PresenceEntry> = {};
  if (!userIds.length) return out;
  const unique = [...new Set(userIds)].slice(0, 100);
  for (const id of unique) {
    out[id] = { status: 'OFFLINE', gameCode: null, roomId: null, roomCode: null, joinable: false, updatedAt: 0 };
  }

  const placeholders = unique.map((_, i) => `?${i + 1}`).join(',');
  const r = await db
    .prepare(
      `SELECT p.user_id AS userId, p.status, p.game_code AS gameCode, p.room_id AS roomId, p.updated_at AS updatedAt,
              COALESCE(s.show_presence, 1) AS showPresence,
              COALESCE(s.show_current_room, 1) AS showCurrentRoom,
              r.code AS roomCode, r.status AS roomStatus,
              COALESCE(r.access_mode, r.visibility) AS roomAccess,
              r.player_count AS playerCount, r.max_players AS maxPlayers
       FROM user_presence p
       LEFT JOIN user_settings s ON s.user_id = p.user_id
       LEFT JOIN game_rooms r ON r.id = p.room_id
       WHERE p.user_id IN (${placeholders})`,
    )
    .bind(...unique)
    .all<{
      userId: string;
      status: string;
      gameCode: string | null;
      roomId: string | null;
      updatedAt: number;
      showPresence: number;
      showCurrentRoom: number;
      roomCode: string | null;
      roomStatus: string | null;
      roomAccess: string | null;
      playerCount: number | null;
      maxPlayers: number | null;
    }>();

  for (const row of r.results) {
    if (!row.showPresence) {
      out[row.userId] = { status: 'OFFLINE', gameCode: null, roomId: null, roomCode: null, joinable: false, updatedAt: 0 };
      continue;
    }
    const status = effectiveStatus({ status: row.status, updatedAt: row.updatedAt }, now);
    if (status === 'OFFLINE') {
      out[row.userId] = { status: 'OFFLINE', gameCode: null, roomId: null, roomCode: null, joinable: false, updatedAt: row.updatedAt };
      continue;
    }
    const roomOpen = row.roomStatus === 'WAITING' || row.roomStatus === 'PLAYING';
    const roomVisible =
      Boolean(row.showCurrentRoom) &&
      Boolean(row.roomId) &&
      roomOpen &&
      (row.roomAccess === 'PUBLIC' || row.roomAccess === 'FRIENDS_ONLY');
    const joinable =
      roomVisible &&
      row.roomStatus === 'WAITING' &&
      row.playerCount != null &&
      row.maxPlayers != null &&
      row.playerCount < row.maxPlayers;

    out[row.userId] = {
      status,
      gameCode: row.showCurrentRoom ? row.gameCode : null,
      roomId: roomVisible ? row.roomId : null,
      roomCode: roomVisible ? row.roomCode : null,
      joinable,
      updatedAt: row.updatedAt,
    };
  }
  return out;
}
