import { getEngine, type GameEngine } from '@gp/shared';
import type { Env } from '../env';
import { assertNotBanned, requirePlayer, requireUser } from '../lib/auth';
import * as db from '../lib/db';
import { fail, newId } from '../lib/http';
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

async function createRoomRecord(
  env: Env,
  user: { id: string; displayName: string },
  gameCode: string,
  visibility: 'PUBLIC' | 'PRIVATE',
  maxPlayers: number,
  settings: Record<string, unknown>,
  now: number,
  requestId: string,
) {
  if ((await db.countHostedRooms(env.DB, user.id, now)) >= MAX_HOSTED_ROOMS)
    fail(409, 'TOO_MANY_ROOMS', `Bạn chỉ được mở tối đa ${MAX_HOSTED_ROOMS} phòng cùng lúc`);

  const roomId = newId('r_');
  let roomCode = '';
  for (let attempt = 0; ; attempt++) {
    roomCode = newRoomCode();
    try {
      await db.insertRoom(env.DB, { id: roomId, code: roomCode, gameCode, hostUserId: user.id, visibility, maxPlayers, settings, expiresAt: now + ROOM_TTL_MS }, now);
      break;
    } catch (e) {
      if (!db.isUniqueError(e) || attempt >= 4) throw e;
    }
  }

  const init = { roomId, roomCode, gameCode, hostUserId: user.id, hostName: user.displayName, visibility, maxPlayers, settings };
  const res = await callRoom(env, roomId, 'init', init).catch((e: unknown) => (console.error(JSON.stringify({ level: 'error', requestId, roomId, msg: String(e) })), null));
  if (!res?.ok) {
    await db.setRoomStatus(env.DB, roomId, 'CANCELLED', now);
    fail(503, 'ROOM_INIT_FAILED', 'Không tạo được phòng, thử lại sau');
  }
  return { roomId, roomCode, status: 'WAITING' as const };
}

export const roomRoutes = [
  route('POST', '/rooms', { auth: 'user', body: createRoomBody }, async (c) => {
    const u = requirePlayer(c.user);
    await assertNotBanned(c.env.DB, u.id, c.now);
    const engine = await enabledEngine(c.env.DB, c.body.gameCode);
    const settings = checkSettings(engine, c.body.maxPlayers, c.body.settings);
    return createRoomRecord(c.env, u, c.body.gameCode, c.body.visibility, c.body.maxPlayers, settings, c.now, c.requestId);
  }),

  route('POST', '/rooms/quick-match', { auth: 'user', body: quickMatchBody }, async (c) => {
    const u = requirePlayer(c.user);
    await assertNotBanned(c.env.DB, u.id, c.now);
    const engine = await enabledEngine(c.env.DB, c.body.gameCode);
    const open = await db.listPublicRooms(c.env.DB, c.body.gameCode, { t: Number.MAX_SAFE_INTEGER, id: '' }, c.now, 10);
    const candidate = open.results.find((r) => Number(r.playerCount) < Number(r.maxPlayers));
    if (candidate) return { roomId: candidate.roomId, roomCode: String(candidate.roomCode ?? ''), created: false };
    const maxPlayers = Math.min(engine.meta.maxPlayers, Math.max(engine.meta.minPlayers, 4));
    const settings = checkSettings(engine, maxPlayers, {});
    const created = await createRoomRecord(c.env, u, c.body.gameCode, 'PUBLIC', maxPlayers, settings, c.now, c.requestId);
    return { roomId: created.roomId, roomCode: created.roomCode, created: true };
  }),

  route('GET', '/rooms', { auth: 'none' }, async (c) => {
    const gameCode = c.url.searchParams.get('gameCode')?.slice(0, 32) || null;
    const rows = await db.listPublicRooms(c.env.DB, gameCode, parseCursor(c.url.searchParams.get('cursor')), c.now, 21);
    return page(rows.results, 20, 'createdAt', 'roomId');
  }),

  // The code is the invitation, so private rooms resolve too; per-IP limit slows code guessing.
  route('GET', '/rooms/by-code/:code', { auth: 'user', ipLimit: 30 }, async (c) => {
    const room = await db.getRoomByCode(c.env.DB, c.params.code!.toUpperCase());
    if (!room || CLOSED.has(room.status)) fail(404, 'ROOM_NOT_FOUND', 'Không tìm thấy phòng');
    return { roomId: room!.id };
  }),

  route('GET', '/rooms/:roomId', { auth: 'none' }, async (c) => {
    const room = await roomOr404(c.env.DB, c.params.roomId!);
    const res = await callRoom(c.env, room.id, 'view');
    return relay(res.status, await res.text());
  }),

  route('POST', '/rooms/:roomId/join-ticket', { auth: 'user', body: joinTicketBody }, async (c) => {
    const u = requirePlayer(c.user);
    const room = await roomOr404(c.env.DB, c.params.roomId!);
    if (CLOSED.has(room.status) || (room.status === 'WAITING' && (room.expiresAt ?? Infinity) < c.now)) fail(409, 'ROOM_CLOSED', 'Phòng đã đóng');
    await assertNotBanned(c.env.DB, u.id, c.now);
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

