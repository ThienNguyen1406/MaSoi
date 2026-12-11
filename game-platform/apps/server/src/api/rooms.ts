import { getEngine, type GameEngine, type RoomAccessMode } from '@gp/shared';
import { z } from 'zod';
import type { Env } from '../env';
import { assertNotBanned, requirePlayer, requireUser } from '../lib/auth';
import * as db from '../lib/db';
import { areFriends } from '../lib/friends';
import { fail, newId } from '../lib/http';
import {
  cancelMatchmaking,
  expireTickets,
  findMatchableWaitingRoom,
  findQueuedPeer,
  getMyMatchmakingStatus,
  markTicketsMatched,
  upsertQueueTicket,
} from '../lib/matchmaking';
import { assertNotBlocked } from '../lib/social/blocks';
import { createRoomInvitation, hasRoomInvitation } from '../lib/social/invitations';
import { signTicket, TICKET_TTL_SECONDS } from '../lib/ticket';
import { page, parseCursor, route } from './core';
import { createRoomBody, joinTicketBody, quickMatchBody, roomSettingsBody } from './schemas';

const ROOM_TTL_MS = 2 * 3600 * 1000;
const MAX_HOSTED_ROOMS = 3;
const CLOSED = new Set(['CANCELLED', 'EXPIRED']);
/** No 0/O, 1/I. 32 symbols, so `byte % 32` is unbiased. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const newRoomCode = (): string => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ROOM_CODE_ALPHABET[b % 32]).join('');

const stub = (env: Env, roomId: string) => env.GAME_ROOM.get(env.GAME_ROOM.idFromName(roomId));
export const callRoom = (env: Env, roomId: string, path: string, body?: unknown) =>
  stub(env, roomId).fetch(`https://room/${path}`, body === undefined ? { method: 'GET' } : { method: 'POST', body: JSON.stringify(body) });
export const relay = (status: number, text: string) => new Response(text, { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

async function hashRoomPassword(roomId: string, password: string): Promise<string> {
  const bytes = new TextEncoder().encode(`room:${roomId}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function checkSettings(engine: GameEngine, maxPlayers: number, raw: unknown): Record<string, unknown> {
  const { minPlayers, maxPlayers: max } = engine.meta;
  if (maxPlayers < minPlayers || maxPlayers > max) fail(400, 'INVALID_MAX_PLAYERS', `Số người chơi phải từ ${minPlayers} đến ${max}`);
  try {
    return engine.parseSettings(raw, maxPlayers);
  } catch (e) {
    return fail(400, 'INVALID_SETTINGS', 'Cài đặt không hợp lệ', { reason: String((e as Error)?.message ?? e).slice(0, 300) });
  }
}

async function enabledEngine(d1: D1Database, code: string): Promise<GameEngine> {
  const game = await db.getGame(d1, code);
  const engine = getEngine(code);
  if (!game?.enabled || !engine) fail(404, 'GAME_NOT_FOUND', 'Trò chơi không tồn tại hoặc đang tắt');
  return engine!;
}

const roomOr404 = async (d1: D1Database, id: string) => (await db.getRoom(d1, id)) ?? fail(404, 'ROOM_NOT_FOUND', 'Không tìm thấy phòng');

export async function createRoomRecord(
  env: Env,
  user: { id: string; displayName: string },
  gameCode: string,
  visibility: 'PUBLIC' | 'PRIVATE',
  maxPlayers: number,
  settings: Record<string, unknown>,
  now: number,
  requestId: string,
  opts: { accessMode?: RoomAccessMode; password?: string; skipHostLimit?: boolean } = {},
) {
  if (!opts.skipHostLimit && (await db.countHostedRooms(env.DB, user.id, now)) >= MAX_HOSTED_ROOMS)
    fail(409, 'TOO_MANY_ROOMS', `Bạn chỉ được mở tối đa ${MAX_HOSTED_ROOMS} phòng cùng lúc`);

  const accessMode: RoomAccessMode = opts.accessMode ?? visibility;
  const legacyVisibility: 'PUBLIC' | 'PRIVATE' = accessMode === 'PUBLIC' ? 'PUBLIC' : 'PRIVATE';
  const roomId = newId('r_');
  const passwordHash = opts.password ? await hashRoomPassword(roomId, opts.password) : null;

  let roomCode = '';
  for (let attempt = 0; ; attempt++) {
    roomCode = newRoomCode();
    try {
      await db.insertRoom(
        env.DB,
        {
          id: roomId,
          code: roomCode,
          gameCode,
          hostUserId: user.id,
          visibility: legacyVisibility,
          accessMode,
          passwordHash,
          maxPlayers,
          settings,
          expiresAt: now + ROOM_TTL_MS,
        },
        now,
      );
      break;
    } catch (e) {
      if (!db.isUniqueError(e) || attempt >= 4) throw e;
    }
  }

  const init = {
    roomId,
    roomCode,
    gameCode,
    hostUserId: user.id,
    hostName: user.displayName,
    visibility: legacyVisibility,
    accessMode,
    hasPassword: Boolean(passwordHash),
    maxPlayers,
    settings,
  };
  const res = await callRoom(env, roomId, 'init', init).catch((e: unknown) => (console.error(JSON.stringify({ level: 'error', requestId, roomId, msg: String(e) })), null));
  if (!res?.ok) {
    await db.setRoomStatus(env.DB, roomId, 'CANCELLED', now);
    fail(503, 'ROOM_INIT_FAILED', 'Không tạo được phòng, thử lại sau');
  }
  return { roomId, roomCode, status: 'WAITING' as const, accessMode };
}

const roomInviteAliasBody = z.object({
  receiverId: z.string().max(64),
  message: z.string().max(120).optional(),
});

const matchmakingEnqueueBody = z.object({
  gameCode: z.string().max(32),
  mode: z.string().max(32).default('standard'),
  preferFriends: z.boolean().default(true),
});

export const roomRoutes = [
  route('POST', '/rooms', { auth: 'user', body: createRoomBody }, async (c) => {
    const u = requirePlayer(c.user);
    await assertNotBanned(c.env.DB, u.id, c.now);
    const engine = await enabledEngine(c.env.DB, c.body.gameCode);
    const settings = checkSettings(engine, c.body.maxPlayers, c.body.settings);
    return createRoomRecord(c.env, u, c.body.gameCode, c.body.visibility, c.body.maxPlayers, settings, c.now, c.requestId, {
      accessMode: c.body.accessMode,
      password: c.body.password,
    });
  }),

  route('POST', '/rooms/quick-match', { auth: 'user', body: quickMatchBody }, async (c) => {
    const u = requirePlayer(c.user);
    await assertNotBanned(c.env.DB, u.id, c.now);
    const engine = await enabledEngine(c.env.DB, c.body.gameCode);
    const candidate = await findMatchableWaitingRoom(c.env.DB, u.id, c.body.gameCode, true, c.now);
    if (candidate) return { roomId: candidate.roomId, roomCode: candidate.roomCode, created: false };
    const maxPlayers = Math.min(engine.meta.maxPlayers, Math.max(engine.meta.minPlayers, 4));
    const settings = checkSettings(engine, maxPlayers, {});
    const created = await createRoomRecord(c.env, u, c.body.gameCode, 'PUBLIC', maxPlayers, settings, c.now, c.requestId);
    return { roomId: created.roomId, roomCode: created.roomCode, created: true };
  }),

  route('POST', '/matchmaking/enqueue', { auth: 'user', body: matchmakingEnqueueBody }, async (c) => {
    const u = requirePlayer(c.user);
    await assertNotBanned(c.env.DB, u.id, c.now);
    const engine = await enabledEngine(c.env.DB, c.body.gameCode);
    await expireTickets(c.env.DB, c.now);

    const existingRoom = await findMatchableWaitingRoom(c.env.DB, u.id, c.body.gameCode, c.body.preferFriends, c.now);
    if (existingRoom) {
      await markTicketsMatched(c.env.DB, [u.id], existingRoom.roomId);
      return { status: 'MATCHED', roomId: existingRoom.roomId, roomCode: existingRoom.roomCode };
    }

    const stat = await c.env.DB
      .prepare('SELECT rating FROM user_statistics WHERE user_id = ?1 AND game_code = ?2')
      .bind(u.id, c.body.gameCode)
      .first<{ rating: number | null }>();
    const rating = stat?.rating ?? 1200;

    const peer = await findQueuedPeer(c.env.DB, u.id, c.body.gameCode, c.body.mode, rating, c.now);
    if (peer) {
      const maxPlayers = Math.min(engine.meta.maxPlayers, Math.max(engine.meta.minPlayers, 4));
      const settings = checkSettings(engine, maxPlayers, {});
      const created = await createRoomRecord(c.env, u, c.body.gameCode, 'PUBLIC', maxPlayers, settings, c.now, c.requestId, {
        skipHostLimit: true,
      });
      await markTicketsMatched(c.env.DB, [u.id, peer.userId], created.roomId);
      return { status: 'MATCHED', roomId: created.roomId, roomCode: created.roomCode };
    }

    const ticket = await upsertQueueTicket(c.env.DB, u.id, c.body.gameCode, c.body.mode, c.body.preferFriends, rating, c.now);
    return { status: 'QUEUED', ticket };
  }),

  route('GET', '/matchmaking/status', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    return { ticket: await getMyMatchmakingStatus(c.env.DB, u.id, c.now) };
  }),

  route('DELETE', '/matchmaking/cancel', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    await cancelMatchmaking(c.env.DB, u.id);
    return { ok: true };
  }),

  route('GET', '/rooms', { auth: 'optional' }, async (c) => {
    const gameCode = c.url.searchParams.get('gameCode')?.slice(0, 32) || null;
    const accessParam = (c.url.searchParams.get('access') ?? 'ALL').toUpperCase();
    const accessFilter = accessParam === 'FRIENDS_ONLY' || accessParam === 'PUBLIC' ? accessParam : 'ALL';
    const cursor = parseCursor(c.url.searchParams.get('cursor'));
    const rows = c.user
      ? await db.listBrowseRooms(c.env.DB, c.user.id, gameCode, accessFilter, cursor, c.now, 21)
      : await db.listPublicRooms(c.env.DB, gameCode, cursor, c.now, 21);
    return page(
      rows.results.map((r) => ({ ...r, hasPassword: Boolean(r.hasPassword) })),
      20,
      'createdAt',
      'roomId',
    );
  }),

  // The code is the invitation, so private rooms resolve too; per-IP limit slows code guessing.
  route('GET', '/rooms/by-code/:code', { auth: 'user', ipLimit: 30 }, async (c) => {
    const room = await db.getRoomByCode(c.env.DB, c.params.code!.toUpperCase());
    if (!room || CLOSED.has(room.status)) fail(404, 'ROOM_NOT_FOUND', 'Không tìm thấy phòng');
    return { roomId: room!.id, hasPassword: Boolean(room!.passwordHash), accessMode: room!.accessMode };
  }),

  route('GET', '/rooms/:roomId', { auth: 'none' }, async (c) => {
    const room = await roomOr404(c.env.DB, c.params.roomId!);
    const res = await callRoom(c.env, room.id, 'view');
    return relay(res.status, await res.text());
  }),

  route('POST', '/rooms/:roomId/invite', { auth: 'user', body: roomInviteAliasBody }, async (c) => {
    const u = requirePlayer(c.user);
    const invitation = await createRoomInvitation(c.env.DB, u.id, c.body.receiverId, c.params.roomId!, c.now, c.body.message);
    return { invitation };
  }),

  route('POST', '/rooms/:roomId/join-ticket', { auth: 'user', body: joinTicketBody }, async (c) => {
    const u = requirePlayer(c.user);
    const room = await roomOr404(c.env.DB, c.params.roomId!);
    if (CLOSED.has(room.status) || (room.status === 'WAITING' && (room.expiresAt ?? Infinity) < c.now)) fail(409, 'ROOM_CLOSED', 'Phòng đã đóng');
    await assertNotBanned(c.env.DB, u.id, c.now);

    if (room.hostUserId !== u.id) {
      await assertNotBlocked(c.env.DB, u.id, room.hostUserId);
      const alreadySeated = await c.env.DB
        .prepare('SELECT 1 FROM room_players WHERE room_id = ?1 AND user_id = ?2 AND left_at IS NULL')
        .bind(room.id, u.id)
        .first();

      if (!alreadySeated) {
        if (room.accessMode === 'FRIENDS_ONLY') {
          const ok = (await areFriends(c.env.DB, u.id, room.hostUserId)) || (await hasRoomInvitation(c.env.DB, room.id, u.id, c.now));
          if (!ok) fail(403, 'ROOM_FRIENDS_ONLY', 'Phòng này chỉ dành cho bạn bè của chủ phòng');
        }
        if (room.accessMode === 'INVITE_ONLY') {
          const invited = await hasRoomInvitation(c.env.DB, room.id, u.id, c.now);
          if (!invited) fail(403, 'ROOM_INVITE_ONLY', 'Phòng này yêu cầu lời mời trực tiếp từ người trong phòng');
        }
        if (room.passwordHash) {
          const provided = c.body.password ?? '';
          if (!provided) fail(403, 'PASSWORD_REQUIRED', 'Phòng này có mật khẩu');
          const hashed = await hashRoomPassword(room.id, provided);
          if (hashed !== room.passwordHash) fail(403, 'BAD_ROOM_PASSWORD', 'Mật khẩu phòng không đúng');
        }
      }
    }

    c.exec.waitUntil(db.recordRecentGame(c.env.DB, u.id, room.gameCode, c.now));
    const ticket = await signTicket(c.env.TICKET_SECRET, { sub: u.id, room: room.id, name: u.displayName, role: c.body.asSpectator ? 'spectator' : 'player' });
    return { ticket, wsPath: `/ws/rooms/${room.id}`, expiresIn: TICKET_TTL_SECONDS };
  }),

  route('POST', '/rooms/:roomId/leave', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    const room = await roomOr404(c.env.DB, c.params.roomId!);
    const res = await callRoom(c.env, room.id, 'leave', { userId: u.id });
    return relay(res.status, await res.text());
  }),

  route('PATCH', '/rooms/:roomId/settings', { auth: 'user', body: roomSettingsBody }, async (c) => {
    const u = requireUser(c.user);
    const room = await roomOr404(c.env.DB, c.params.roomId!);
    if (room.hostUserId !== u.id) fail(403, 'NOT_HOST', 'Chỉ chủ phòng được đổi cài đặt');
    const engine = getEngine(room.gameCode) ?? fail(404, 'GAME_NOT_FOUND', 'Trò chơi không tồn tại');
    const maxPlayers = c.body.maxPlayers ?? room.maxPlayers;
    const settings = checkSettings(engine, maxPlayers, c.body.settings);
    const res = await callRoom(c.env, room.id, 'settings', { userId: u.id, settings, maxPlayers });
    const text = await res.text();
    if (res.ok) await db.updateRoomSettings(c.env.DB, room.id, settings, maxPlayers, c.now);
    return relay(res.status, text);
  }),
];
