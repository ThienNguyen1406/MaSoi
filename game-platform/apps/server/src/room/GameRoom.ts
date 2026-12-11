/**
 * GameRoom Durable Object: one per room. Owns seats, match state, timers, chat and the D1 match result.
 * All recoverable state lives in DO storage (key 'room' + per-user idempotency rings, ticket jtis, chat per channel);
 * `this.room` is only a cache reloaded in the constructor after hibernation/eviction.
 * Internal HTTP (/init, /leave, /settings, /view) is reachable only from the Worker; /ws/* accepts only WebSocket upgrades.
 */
import { DurableObject } from 'cloudflare:workers';
import { z } from 'zod';
import { cryptoRng, getEngine, type ClientMessage, type Envelope, type GameEngine, type GameOutcome, type RoomAccessMode, type RoomStatus, type RoomView, type ServerMessage } from '@gp/shared';
import type { Env } from '../env';
import { HttpError, errorResponse, fail, json, newId } from '../lib/http';
import { setRoomPresence } from '../lib/presence';
import { verifyTicket } from '../lib/ticket';
import { activeSeats, canStart, chatAccess, decideJoin, nextHost, pruneJtis, rateCheck, remember, type RateWindow, type Seat } from './logic';
import { cleanChat, parseClientMessage } from './messages';
import { abortMatch, commitResult, recordMatchStart, syncRoom, type MatchRecord } from './d1';

interface RoomData {
  roomId: string;
  roomCode: string;
  gameCode: string;
  hostUserId: string;
  visibility: 'PUBLIC' | 'PRIVATE';
  accessMode?: RoomAccessMode;
  hasPassword?: boolean;
  maxPlayers: number;
  settings: Record<string, unknown>;
  status: RoomStatus;
  seats: Seat[];
  matchId: string | null;
  stateVersion: number;
  /** Serialized engine state of the current/last match. */
  game: unknown;
  deadline: number | null;
  outcome: GameOutcome | null;
  /** Winner of the last finished match; kept across rematch so engines can give them the opening turn. */
  lastWinnerId?: string;
  match: MatchRecord | null;
  /** Finished match not yet committed to D1 (retried by the alarm). */
  pending: { match: MatchRecord; outcome: GameOutcome; finishedAt: number } | null;
  lastActiveAt: number;
}

interface Attachment {
  userId: string;
  name: string;
  role: 'player' | 'spectator';
}

interface ChatMessage {
  id: string;
  channel: string;
  userId: string;
  displayName: string;
  text: string;
  at: number;
}

type Out = ServerMessage extends infer M ? (M extends unknown ? Omit<M, keyof Envelope> : never) : never;

const IDLE_EXPIRY_MS = 2 * 60 * 60 * 1000;
const EMPTY_WAITING_EXPIRY_MS = 15 * 60 * 1000;
const COMMIT_RETRY_MS = 30_000;
const CHAT_KEEP = 50;
const OPEN = 1;
const REACTION_EMOJIS = new Set(['👍', '😂', '🔥', '😭', '👏', '😱', '🤔', '🎉']);

const initSchema = z.object({
  roomId: z.string().min(1).max(64),
  roomCode: z.string().min(1).max(32),
  gameCode: z.string().min(1).max(32),
  hostUserId: z.string().min(1).max(64),
  hostName: z.string().min(1).max(64),
  visibility: z.enum(['PUBLIC', 'PRIVATE']),
  accessMode: z.enum(['PUBLIC', 'PRIVATE', 'FRIENDS_ONLY', 'INVITE_ONLY']).optional(),
  hasPassword: z.boolean().optional(),
  maxPlayers: z.number().int().min(1).max(64),
  settings: z.record(z.string(), z.unknown()),
});
const leaveSchema = z.object({ userId: z.string().min(1).max(64) });
const settingsSchema = z.object({ userId: z.string().min(1).max(64), settings: z.record(z.string(), z.unknown()), maxPlayers: z.number().int().optional() });

const log = (fields: Record<string, unknown>) => console.log(JSON.stringify({ level: 'info', src: 'GameRoom', ...fields }));
const logErr = (fields: Record<string, unknown>, err: unknown) =>
  console.error(JSON.stringify({ level: 'error', src: 'GameRoom', ...fields, err: String((err as Error)?.message ?? err).slice(0, 300) }));

export class GameRoom extends DurableObject<Env> {
  private room: RoomData | null = null;
  // shortcut: rate windows are in memory, so hibernation resets them; persist in the attachment if abuse shows up.
  private rates = new WeakMap<WebSocket, RateWindow>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<RoomData>('room')) ?? null;
    });
  }

  // ---------------- HTTP ----------------

  override async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const requestId = req.headers.get('x-request-id')?.slice(0, 64) || 'do';
    try {
      if (url.pathname.startsWith('/ws/')) {
        if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') fail(400, 'WEBSOCKET_REQUIRED', 'Cần kết nối WebSocket');
        return await this.upgrade(req, url);
      }
      const route = `${req.method} ${url.pathname}`;
      if (route === 'POST /init') return json(await this.init(initSchema.parse(await req.json())));
      if (route === 'POST /leave') {
        await this.leave(leaveSchema.parse(await req.json()).userId, {});
        return json({ ok: true });
      }
      if (route === 'POST /settings') return json(await this.updateSettings(settingsSchema.parse(await req.json())));
      if (route === 'GET /view') return json({ room: this.view(this.mustRoom()) });
      if (route === 'POST /close') return json(await this.close());
      if (route === 'POST /stop') return json(await this.stop());
      fail(404, 'NOT_FOUND', 'Không tìm thấy');
    } catch (err) {
      if (err instanceof z.ZodError) return errorResponse(new HttpError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ'), requestId);
      return errorResponse(err, requestId);
    }
    return errorResponse(new Error('unreachable'), requestId);
  }

  private mustRoom(): RoomData {
    return this.room ?? fail(404, 'ROOM_NOT_FOUND', 'Không tìm thấy phòng');
  }

  private engine(r: RoomData): GameEngine {
    return getEngine(r.gameCode) ?? fail(500, 'GAME_NOT_FOUND', 'Trò chơi không tồn tại');
  }

  private async init(b: z.infer<typeof initSchema>): Promise<{ ok: true }> {
    if (this.room) return { ok: true };
    if (!getEngine(b.gameCode)) fail(400, 'GAME_NOT_FOUND', 'Trò chơi không tồn tại');
    this.room = {
      roomId: b.roomId,
      roomCode: b.roomCode,
      gameCode: b.gameCode,
      hostUserId: b.hostUserId,
      visibility: b.visibility,
      accessMode: b.accessMode ?? b.visibility,
      hasPassword: Boolean(b.hasPassword),
      maxPlayers: b.maxPlayers,
      settings: b.settings,
      status: 'WAITING',
      seats: [{ userId: b.hostUserId, displayName: b.hostName, seatNo: 0, ready: false }],
      matchId: null,
      stateVersion: 0,
      game: null,
      deadline: null,
      outcome: null,
      match: null,
      pending: null,
      lastActiveAt: Date.now(),
    };
    await this.persist({}, { room: true });
    return { ok: true };
  }

  private async updateSettings(b: z.infer<typeof settingsSchema>): Promise<{ room: RoomView }> {
    const r = this.mustRoom();
    if (b.userId !== r.hostUserId) fail(403, 'NOT_HOST', 'Chỉ chủ phòng được đổi cài đặt');
    if (r.status !== 'WAITING') fail(409, 'ROOM_NOT_WAITING', 'Phòng không ở trạng thái chờ');
    if (b.maxPlayers !== undefined) {
      const meta = this.engine(r).meta;
      const maxSeat = Math.max(-1, ...r.seats.map((s) => s.seatNo));
      if (b.maxPlayers < meta.minPlayers || b.maxPlayers > meta.maxPlayers || b.maxPlayers <= maxSeat)
        fail(400, 'BAD_MAX_PLAYERS', 'Số người tối đa không hợp lệ');
      r.maxPlayers = b.maxPlayers;
    }
    r.settings = b.settings;
    for (const s of r.seats) s.ready = false; // players readied for the old settings
    await this.persist({}, { room: true });
    return { room: this.view(r) };
  }

  // ---------------- WebSocket ----------------

  private async upgrade(req: Request, url: URL): Promise<Response> {
    const allowed = this.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
    const origin = req.headers.get('Origin');
    const sameOrigin = Boolean(origin && origin === url.origin);
    if (!allowed.includes('*') && !sameOrigin && (!origin || !allowed.includes(origin))) {
      fail(403, 'BAD_ORIGIN', 'Nguồn kết nối không được phép');
    }

    const roomId = url.pathname.split('/')[3] ?? '';
    const r = this.room;
    if (!r || r.roomId !== roomId) fail(404, 'ROOM_NOT_FOUND', 'Không tìm thấy phòng');
    if (r!.status === 'CANCELLED' || r!.status === 'EXPIRED') fail(410, 'ROOM_CLOSED', 'Phòng đã đóng');

    const claims = await verifyTicket(this.env.TICKET_SECRET, url.searchParams.get('ticket') ?? '', roomId);
    if (!claims) fail(401, 'BAD_TICKET', 'Vé vào phòng không hợp lệ hoặc đã hết hạn');
    const c = claims!;
    const room = this.room!; // re-read after the await (input gates keep it consistent)
    const now = Date.now();
    const jtis = pruneJtis((await this.ctx.storage.get<Record<string, number>>('jti')) ?? {}, now);
    if (jtis[c.jti]) fail(401, 'TICKET_REUSED', 'Vé vào phòng đã được dùng');
    jtis[c.jti] = c.exp;

    const join = decideJoin(room.seats, c.sub, c.role, room.status, room.maxPlayers);
    if (join.role === 'player' && !join.reconnect) {
      room.seats.push({ userId: c.sub, displayName: c.name, seatNo: join.seatNo, ready: false });
      await this.persist({ jti: jtis }, { room: true });
    } else {
      await this.ctx.storage.put('jti', jtis);
    }

    for (const old of this.ctx.getWebSockets(`u:${c.sub}`)) this.closeWs(old, 4000, 'replaced');
    const pair = new WebSocketPair();
    const ws = pair[1];
    this.ctx.acceptWebSocket(ws, [`u:${c.sub}`]);
    const att: Attachment = { userId: c.sub, name: room.seats.find((s) => s.userId === c.sub)?.displayName ?? c.name, role: join.role };
    ws.serializeAttachment(att);
    log({ roomId, userId: c.sub, event: 'join', role: join.role });
    this.ctx.waitUntil(
      setRoomPresence(
        this.env.DB,
        c.sub,
        room.status === 'PLAYING' ? 'IN_GAME' : 'IN_ROOM',
        room.gameCode,
        room.roomId,
        now,
      ),
    );

    this.send(ws, { type: 'room.snapshot', payload: { room: this.view(room), you: { userId: c.sub, role: join.role } } });
    if (room.game !== null && room.matchId) {
      const engine = this.engine(room);
      this.send(ws, { type: 'game.public_state', payload: { matchId: room.matchId, state: engine.getPublicState(room.game), deadline: room.deadline } });
      const priv = this.isActive(room, c.sub) ? engine.getPrivateState(room.game, c.sub) : null;
      if (priv != null) this.send(ws, { type: 'game.private_state', payload: { matchId: room.matchId, state: priv } });
      if (room.status === 'FINISHED' && room.outcome) {
        this.send(ws, { type: 'match.finished', payload: { matchId: room.matchId, outcome: room.outcome } });
      }
    }
    const chatChannels = this.chatFor(room, c.sub).read;
    if (chatChannels.length) {
      const chatKeys = chatChannels.map((ch) => `chat:${ch}`);
      const stored = await this.ctx.storage.get<ChatMessage[]>(chatKeys);
      for (const ch of chatChannels) {
        for (const m of stored.get(`chat:${ch}`) ?? []) this.send(ws, { type: 'chat.message', payload: m });
      }
    }
    this.broadcast({ type: 'room.updated', payload: { room: this.view(room) } }, ws);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment | null;
    const r = this.room;
    if (!att || !r) return this.closeWs(ws, 1011, 'no room');

    const rl = rateCheck(this.rates.get(ws), Date.now());
    this.rates.set(ws, rl.win);
    if (rl.verdict === 'abuse') return this.closeWs(ws, 1008, 'rate limit');
    if (rl.verdict === 'limited') return this.send(ws, { type: 'game.error', payload: { code: 'RATE_LIMITED', message: 'Bạn gửi quá nhanh' } });

    const parsed = parseClientMessage(raw);
    if (!parsed.ok) {
      const message = parsed.code === 'TOO_LARGE' ? 'Tin nhắn quá lớn' : 'Tin nhắn không hợp lệ';
      return this.send(ws, { type: 'game.error', payload: { code: parsed.code, message, ...(parsed.requestId ? { requestId: parsed.requestId } : {}) } });
    }
    const msg = parsed.msg;
    if (msg.type === 'ping') return this.send(ws, { type: 'pong', payload: {} });

    try {
      if (msg.type === 'chat.send') return await this.chat(r, att, msg.payload);
      if (msg.type === 'room.reaction') return this.react(att, msg.payload.emoji);
      const ringKey = `req:${att.userId}`;
      const ring = (await this.ctx.storage.get<string[]>(ringKey)) ?? [];
      if (ring.includes(msg.requestId)) return this.ack(ws, msg.requestId);
      const extra = { [ringKey]: remember(ring, msg.requestId) };
      if (msg.type === 'room.leave') {
        this.ack(ws, msg.requestId);
        return await this.leave(att.userId, extra);
      }
      await this.handle(r, att, msg, extra);
      this.ack(ws, msg.requestId);
    } catch (err) {
      if (!(err instanceof HttpError)) logErr({ roomId: r.roomId, matchId: r.matchId, userId: att.userId, type: msg.type }, err);
      const code = err instanceof HttpError ? err.code : 'INTERNAL';
      const message = err instanceof HttpError ? err.message : 'Lỗi máy chủ';
      if (msg.type === 'game.action') this.send(ws, { type: 'game.action_rejected', payload: { requestId: msg.requestId, code, message } });
      else this.send(ws, { type: 'game.error', payload: { code, message, requestId: msg.requestId } });
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    this.rates.delete(ws);
    if (this.room) this.broadcast({ type: 'room.updated', payload: { room: this.view(this.room) } }, ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  private async handle(r: RoomData, att: Attachment, msg: Exclude<ClientMessage, { type: 'ping' | 'chat.send' | 'room.leave' }>, extra: Record<string, unknown>) {
    const ctx = { now: Date.now(), rng: cryptoRng };
    const seat = activeSeats(r.seats).find((s) => s.userId === att.userId);
    switch (msg.type) {
      case 'room.ready': {
        if (r.status !== 'WAITING') fail(409, 'ROOM_NOT_WAITING', 'Phòng không ở trạng thái chờ');
        if (!seat) fail(403, 'NOT_SEATED', 'Bạn không có ghế trong phòng');
        seat!.ready = msg.payload.ready;
        return this.persist(extra, { room: true });
      }
      case 'room.start': {
        if (att.userId !== r.hostUserId) fail(403, 'NOT_HOST', 'Chỉ chủ phòng được bắt đầu');
        if (r.status !== 'WAITING') fail(409, 'ROOM_NOT_WAITING', 'Phòng không ở trạng thái chờ');
        const engine = this.engine(r);
        const ok = canStart(r.seats, r.hostUserId, engine.meta, r.maxPlayers);
        if (!ok.ok) fail(409, ok.code, ok.message);
        const players = activeSeats(r.seats);
        const matchId = newId('m_');
        r.game = engine.createInitialState({ playerIds: players.map((s) => s.userId), settings: r.settings, previousWinnerId: r.lastWinnerId }, ctx);
        r.matchId = matchId;
        r.status = 'PLAYING';
        r.outcome = null;
        r.match = {
          matchId,
          roomId: r.roomId,
          gameCode: r.gameCode,
          rulesVersion: engine.meta.rulesVersion,
          startedAt: ctx.now,
          players: players.map((s) => ({ userId: s.userId, seatNo: s.seatNo })),
        };
        log({ roomId: r.roomId, matchId, event: 'start', players: players.length });
        await this.persist(extra, { room: true, game: true });
        const m = r.match;
        this.ctx.waitUntil(recordMatchStart(this.env.DB, m).catch((e) => logErr({ roomId: r.roomId, matchId, op: 'recordMatchStart' }, e)));
        return;
      }
      case 'room.rematch': {
        if (att.userId !== r.hostUserId) fail(403, 'NOT_HOST', 'Chỉ chủ phòng được chơi lại');
        if (r.status !== 'FINISHED') fail(409, 'ROOM_NOT_FINISHED', 'Ván chưa kết thúc');
        const players = activeSeats(r.seats).map((s) => ({ ...s, ready: false }));
        r.seats = players;
        if (msg.payload.instant) {
          const engine = this.engine(r);
          if (players.length < engine.meta.minPlayers || players.length > Math.min(engine.meta.maxPlayers, r.maxPlayers)) {
            fail(409, 'BAD_PLAYER_COUNT', `Cần ${engine.meta.minPlayers}–${engine.meta.maxPlayers} người chơi`);
          }
          const matchId = newId('m_');
          r.game = engine.createInitialState({ playerIds: players.map((s) => s.userId), settings: r.settings, previousWinnerId: r.lastWinnerId }, ctx);
          r.matchId = matchId;
          r.status = 'PLAYING';
          r.outcome = null;
          r.deadline = null;
          r.match = {
            matchId,
            roomId: r.roomId,
            gameCode: r.gameCode,
            rulesVersion: engine.meta.rulesVersion,
            startedAt: ctx.now,
            players: players.map((s) => ({ userId: s.userId, seatNo: s.seatNo })),
          };
          log({ roomId: r.roomId, matchId, event: 'rematch_instant', players: players.length });
          await this.persist(extra, { room: true, game: true });
          const m = r.match;
          this.ctx.waitUntil(recordMatchStart(this.env.DB, m).catch((e) => logErr({ roomId: r.roomId, matchId, op: 'recordMatchStart' }, e)));
          return;
        }
        Object.assign(r, { status: 'WAITING', game: null, matchId: null, deadline: null, outcome: null, match: null });
        return this.persist(extra, { room: true });
      }
      case 'room.kick': {
        if (att.userId !== r.hostUserId) fail(403, 'NOT_HOST', 'Chỉ chủ phòng được mời người chơi ra khỏi phòng');
        if (r.status !== 'WAITING') fail(409, 'ROOM_NOT_WAITING', 'Chỉ có thể mời ra khi phòng đang chờ');
        const targetId = msg.payload.targetUserId;
        if (targetId === att.userId) fail(400, 'SELF', 'Bạn không thể tự mời chính mình ra');
        const targetSeat = activeSeats(r.seats).find((s) => s.userId === targetId);
        if (!targetSeat) fail(404, 'PLAYER_NOT_FOUND', 'Không tìm thấy người chơi này trong phòng');
        r.seats = r.seats.filter((s) => s.userId !== targetId);
        await this.persist(extra, { room: true });
        for (const ws of this.ctx.getWebSockets(`u:${targetId}`)) {
          this.send(ws, { type: 'room.closed', payload: { reason: 'kicked' } });
          this.closeWs(ws, 1000, 'kicked');
        }
        this.ctx.waitUntil(setRoomPresence(this.env.DB, targetId, 'ONLINE', null, null, ctx.now));
        return;
      }
      case 'room.transfer_host': {
        if (att.userId !== r.hostUserId) fail(403, 'NOT_HOST', 'Chỉ chủ phòng được chuyển quyền');
        const targetId = msg.payload.targetUserId;
        if (targetId === att.userId) return;
        const targetSeat = activeSeats(r.seats).find((s) => s.userId === targetId);
        if (!targetSeat) fail(404, 'PLAYER_NOT_FOUND', 'Người chơi không ở trong phòng');
        r.hostUserId = targetId;
        await this.persist(extra, { room: true });
        return;
      }
      case 'game.action': {
        if (r.status !== 'PLAYING') fail(409, 'NOT_PLAYING', 'Ván chơi chưa bắt đầu');
        if (!seat) fail(403, 'NOT_SEATED', 'Bạn không phải người chơi');
        const engine = this.engine(r);
        const v = engine.validateAction(r.game, att.userId, msg.payload.action, ctx);
        if (!v.ok) fail(422, v.code, v.message);
        r.game = engine.applyAction(r.game, att.userId, msg.payload.action, ctx);
        return this.persist(extra, { game: true });
      }
    }
  }

  /** room.leave / POST /leave. WAITING/FINISHED: free the seat. PLAYING: engine hook or forfeit. Spectator: just close. */
  private async leave(userId: string, extra: Record<string, unknown>): Promise<void> {
    const r = this.mustRoom();
    const seat = activeSeats(r.seats).find((s) => s.userId === userId);
    if (seat) {
      let finished: GameOutcome | undefined;
      let game = false;
      if (r.status === 'PLAYING') {
        const engine = this.engine(r);
        seat.left = true;
        seat.ready = false;
        if (engine.onPlayerLeave) {
          r.game = engine.onPlayerLeave(r.game, userId, { now: Date.now(), rng: cryptoRng });
          game = true;
        } else {
          const rest = activeSeats(r.seats);
          if (rest.length <= 1)
            finished = { status: rest.length ? 'WIN' : 'DRAW', winnerIds: rest.map((s) => s.userId), reason: 'opponent_left' };
        }
      } else {
        r.seats = r.seats.filter((s) => s !== seat);
      }
      const host = nextHost(r.seats, r.hostUserId);
      if (host) r.hostUserId = host;
      else if (r.status !== 'PLAYING') r.status = 'CANCELLED';
      log({ roomId: r.roomId, userId, event: 'leave' });
      await this.persist(extra, { room: true, game, finished });
    } else if (Object.keys(extra).length) {
      await this.ctx.storage.put(extra);
    }
    for (const ws of this.ctx.getWebSockets(`u:${userId}`)) {
      this.send(ws, { type: 'room.closed', payload: { reason: 'left' } });
      this.closeWs(ws, 1000, 'left');
    }
    this.ctx.waitUntil(setRoomPresence(this.env.DB, userId, 'ONLINE', null, null, Date.now()));
    if (r.status === 'CANCELLED') this.closeAll('cancelled');
  }

  private async chat(r: RoomData, att: Attachment, p: { text: string; channel?: string }): Promise<void> {
    const text = cleanChat(p.text);
    if (!text) fail(400, 'CHAT_INVALID', 'Tin nhắn trống hoặc quá dài');
    const channel = p.channel ?? 'all';
    if (!this.chatFor(r, att.userId).post.includes(channel)) fail(403, 'CHAT_FORBIDDEN', 'Bạn không được gửi vào kênh này');
    const m: ChatMessage = { id: newId('c_'), channel, userId: att.userId, displayName: att.name, text: text!, at: Date.now() };
    const key = `chat:${channel}`;
    await this.ctx.storage.put(key, [...((await this.ctx.storage.get<ChatMessage[]>(key)) ?? []), m].slice(-CHAT_KEEP));
    for (const ws of this.openSockets()) {
      const a = ws.deserializeAttachment() as Attachment;
      if (this.chatFor(r, a.userId).read.includes(channel)) this.send(ws, { type: 'chat.message', payload: m });
    }
  }

  private react(att: Attachment, emoji: string): void {
    if (!REACTION_EMOJIS.has(emoji)) fail(400, 'BAD_REACTION', 'Biểu tượng không hợp lệ');
    this.broadcast({
      type: 'room.reaction',
      payload: { id: newId('rx_'), userId: att.userId, displayName: att.name, emoji, at: Date.now() },
    });
  }

  // ---------------- state changes ----------------

  /**
   * Persist the room (plus `extra` keys) in one storage write, then broadcast. `game`: engine state changed
   * (recompute deadline + outcome, send projections). `finished`: outcome decided outside the engine (forfeit).
   */
  private async persist(extra: Record<string, unknown>, opts: { room?: boolean; game?: boolean; finished?: GameOutcome }): Promise<void> {
    const r = this.room!;
    const now = Date.now();
    let outcome = opts.finished ?? null;
    if (r.status === 'PLAYING') {
      const engine = this.engine(r);
      if (opts.game) {
        r.deadline = engine.nextDeadline?.(r.game) ?? null;
        outcome ??= engine.checkOutcome(r.game);
      }
      if (outcome) {
        r.status = 'FINISHED';
        r.outcome = outcome;
        r.lastWinnerId = outcome.winnerIds[0] ?? '';
        r.deadline = null;
        if (r.match) r.pending = { match: r.match, outcome, finishedAt: now };
        log({ roomId: r.roomId, matchId: r.matchId, event: 'finished', reason: outcome.reason });
      }
    } else outcome = null;
    r.stateVersion++;
    r.lastActiveAt = now;
    await this.ctx.storage.put({ ...extra, room: r });

    if (opts.game) this.broadcastGame(r);
    if (outcome && r.matchId) this.broadcast({ type: 'match.finished', payload: { matchId: r.matchId, outcome } });
    if (opts.room || outcome) {
      this.broadcast({ type: 'room.updated', payload: { room: this.view(r) } });
      const seats = r.seats.map((s) => ({ ...s }));
      const status = r.status;
      this.ctx.waitUntil(syncRoom(this.env.DB, r.roomId, status, seats, now).catch((e) => logErr({ roomId: r.roomId, op: 'syncRoom' }, e)));
    }
    if (outcome) await this.tryCommit();
    await this.armAlarm();
  }

  private async tryCommit(): Promise<void> {
    const p = this.room?.pending;
    if (!p) return;
    try {
      await commitResult(this.env.DB, p.match, p.outcome, p.finishedAt);
      const r = this.room!;
      if (r.pending === p) {
        r.pending = null;
        await this.ctx.storage.put('room', r);
      }
    } catch (e) {
      logErr({ roomId: p.match.roomId, matchId: p.match.matchId, op: 'commitResult' }, e);
    }
  }

  private async armAlarm(): Promise<void> {
    const r = this.room;
    if (!r) return;
    const at: number[] = [];
    if (r.status === 'PLAYING' && r.deadline != null && this.engine(r).onTimeout) at.push(r.deadline);
    if (r.pending) at.push(Date.now() + COMMIT_RETRY_MS);
    if (r.status === 'WAITING') at.push(r.lastActiveAt + (this.openSockets().length === 0 ? EMPTY_WAITING_EXPIRY_MS : IDLE_EXPIRY_MS));
    if (r.status === 'FINISHED') at.push(r.lastActiveAt + IDLE_EXPIRY_MS);
    if (at.length) await this.ctx.storage.setAlarm(Math.min(...at));
    else await this.ctx.storage.deleteAlarm();
  }

  override async alarm(): Promise<void> {
    const r = this.room;
    if (!r) return;
    const now = Date.now();
    const engine = this.engine(r);
    if (r.status === 'PLAYING' && r.deadline != null && now >= r.deadline && engine.onTimeout) {
      try {
        r.game = engine.onTimeout(r.game, { now, rng: cryptoRng });
        await this.persist({}, { game: true });
      } catch (e) {
        logErr({ roomId: r.roomId, matchId: r.matchId, op: 'onTimeout' }, e);
      }
    }
    if (r.pending) await this.tryCommit();
    const expiryThreshold = r.status === 'WAITING' ? EMPTY_WAITING_EXPIRY_MS : IDLE_EXPIRY_MS;
    if ((r.status === 'WAITING' || r.status === 'FINISHED') && now - r.lastActiveAt >= expiryThreshold && this.openSockets().length === 0) {
      r.status = 'EXPIRED';
      log({ roomId: r.roomId, event: 'expired' });
      await this.persist({}, { room: true });
      this.closeAll('expired');
    }
    await this.armAlarm();
  }

  // ---------------- projections / sending ----------------

  private isActive(r: RoomData, userId: string): boolean {
    return r.seats.some((s) => s.userId === userId && !s.left);
  }

  private chatFor(r: RoomData, userId: string) {
    const active = this.isActive(r, userId);
    const engineCh = r.status === 'PLAYING' && active ? this.engine(r).chatChannels?.(r.game, userId) : undefined;
    return chatAccess(r.status, active, engineCh);
  }

  private openSockets(): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === OPEN);
  }

  private view(r: RoomData): RoomView {
    const open = this.openSockets().map((ws) => ws.deserializeAttachment() as Attachment);
    const online = new Set(open.map((a) => a.userId));
    return {
      roomId: r.roomId,
      roomCode: r.roomCode,
      gameCode: r.gameCode,
      status: r.status,
      hostUserId: r.hostUserId,
      accessMode: r.accessMode ?? r.visibility,
      hasPassword: Boolean(r.hasPassword),
      maxPlayers: r.maxPlayers,
      settings: r.settings,
      players: activeSeats(r.seats).map((s) => ({
        userId: s.userId,
        displayName: s.displayName,
        seatNo: s.seatNo,
        ready: s.ready,
        connected: online.has(s.userId),
        isHost: s.userId === r.hostUserId,
      })),
      spectatorCount: open.filter((a) => a.role === 'spectator').length,
      matchId: r.matchId,
    };
  }

  /** Public state to everyone; private state to each active seated player individually (never broadcast). */
  private broadcastGame(r: RoomData): void {
    if (!r.matchId) return;
    const engine = this.engine(r);
    const pub = { type: 'game.public_state', payload: { matchId: r.matchId, state: engine.getPublicState(r.game), deadline: r.deadline } } as const;
    for (const ws of this.openSockets()) {
      this.send(ws, pub);
      const { userId } = ws.deserializeAttachment() as Attachment;
      const priv = this.isActive(r, userId) ? engine.getPrivateState(r.game, userId) : null;
      if (priv != null) this.send(ws, { type: 'game.private_state', payload: { matchId: r.matchId, state: priv } });
    }
  }

  private envelope(): Envelope {
    return { v: 1, roomId: this.room?.roomId ?? '', stateVersion: this.room?.stateVersion ?? 0, serverTime: Date.now() };
  }

  private send(ws: WebSocket, msg: Out): void {
    try {
      ws.send(JSON.stringify({ ...this.envelope(), ...msg }));
    } catch {
      /* socket already closing */
    }
  }

  private broadcast(msg: Out, except?: WebSocket): void {
    for (const ws of this.openSockets()) if (ws !== except) this.send(ws, msg);
  }

  private ack(ws: WebSocket, requestId: string): void {
    this.send(ws, { type: 'game.action_accepted', payload: { requestId } });
  }

  private closeWs(ws: WebSocket, code: number, reason: string): void {
    try {
      ws.close(code, reason);
    } catch {
      /* already closed */
    }
  }

  /** Admin close: only a room nobody is playing in (WAITING / FINISHED). */
  private async close(): Promise<{ ok: true }> {
    const r = this.mustRoom();
    if (r.status === 'PLAYING') fail(409, 'ROOM_PLAYING', 'Phòng đang chơi, không thể đóng');
    if (r.status === 'CANCELLED' || r.status === 'EXPIRED') return { ok: true };
    r.status = 'CANCELLED';
    log({ roomId: r.roomId, event: 'admin_close' });
    await this.persist({}, { room: true });
    this.closeAll('closed');
    return { ok: true };
  }

  /** Admin stop: drop the match in progress (no result, no stats) and send everyone back to the waiting room. */
  private async stop(): Promise<{ ok: true }> {
    const r = this.mustRoom();
    if (r.status !== 'PLAYING') fail(409, 'ROOM_NOT_PLAYING', 'Phòng không có ván đang chơi');
    const matchId = r.matchId;
    r.seats = activeSeats(r.seats).map((s) => ({ ...s, ready: false }));
    Object.assign(r, { status: 'WAITING', game: null, matchId: null, deadline: null, outcome: null, match: null, pending: null });
    log({ roomId: r.roomId, matchId, event: 'admin_stop' });
    await this.persist({}, { room: true });
    this.broadcast({ type: 'game.error', payload: { code: 'ADMIN_STOPPED', message: 'Quản trị viên đã dừng ván này' } });
    if (matchId) this.ctx.waitUntil(abortMatch(this.env.DB, matchId, Date.now()).catch((e) => logErr({ roomId: r.roomId, matchId, op: 'abortMatch' }, e)));
    return { ok: true };
  }

  private closeAll(reason: string): void {
    for (const ws of this.ctx.getWebSockets()) {
      this.send(ws, { type: 'room.closed', payload: { reason } });
      this.closeWs(ws, 1000, reason);
    }
  }
}
