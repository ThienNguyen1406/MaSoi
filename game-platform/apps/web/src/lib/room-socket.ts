'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, GameOutcome, RoomView, ServerMessage } from '@gp/shared';
import { api, ApiError } from './api';

export type ConnStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';
export interface ChatMsg { id: string; channel: string; userId: string; displayName: string; text: string; at: number }
export interface ReactionMsg { id: string; userId: string; displayName: string; emoji: string; at: number }
export interface RoomError { code: string; message: string; at: number }

export interface RoomSocketState {
  status: ConnStatus;
  room: RoomView | null;
  you: { userId: string; role: 'player' | 'spectator' } | null;
  matchId: string | null;
  publicState: unknown;
  privateState: unknown;
  deadline: number | null;
  clockOffset: number;
  chat: ChatMsg[];
  reactions: ReactionMsg[];
  outcome: (GameOutcome & { matchId: string }) | null;
  /** Last action rejection / game error; `at` changes on every new error so the page can toast it. */
  lastError: RoomError | null;
  /** Set when we stopped for good (room closed, not allowed to join...). */
  fatal: RoomError | null;
}

const initial: RoomSocketState = {
  status: 'connecting', room: null, you: null, matchId: null, publicState: null, privateState: null,
  deadline: null, clockOffset: 0, chat: [], reactions: [], outcome: null, lastError: null, fatal: null,
};

const MAX_CHAT = 200;
const CLOCK_JITTER_MS = 500;

function wsOrigin(): string {
  return (process.env.NEXT_PUBLIC_WS_ORIGIN ?? location.origin).replace(/^http/, 'ws');
}

/** Pure reducer for one server message (exported for tests). Messages older than the last stateVersion are ignored. */
export function applyMessage(s: RoomSocketState, m: ServerMessage, lastVersion: { v: number }, now = Date.now()): RoomSocketState {
  if (m.type === 'room.snapshot') lastVersion.v = m.stateVersion; // full state: resync
  else if (m.stateVersion < lastVersion.v) return s;
  else lastVersion.v = m.stateVersion;
  // Keep clockOffset stable: a few ms of jitter on every message (pong, ack, chat) would hand the board new props and redraw it.
  const offset = m.serverTime - now;
  const base = Math.abs(offset - s.clockOffset) > CLOCK_JITTER_MS ? { ...s, clockOffset: offset } : s;
  switch (m.type) {
    case 'room.snapshot':
      return { ...base, room: m.payload.room, you: m.payload.you, matchId: m.payload.room.matchId,
        ...(m.payload.room.matchId ? {} : { publicState: null, privateState: null, deadline: null }) };
    case 'room.updated': {
      const room = m.payload.room;
      const newMatch = room.matchId !== s.matchId;
      return { ...base, room, matchId: room.matchId,
        outcome: room.status === 'WAITING' || (newMatch && room.matchId) ? null : s.outcome,
        ...(newMatch ? { publicState: null, privateState: null, deadline: null } : {}) };
    }
    case 'game.public_state':
      return { ...base, matchId: m.payload.matchId, publicState: m.payload.state, deadline: m.payload.deadline,
        outcome: s.outcome && s.outcome.matchId !== m.payload.matchId ? null : s.outcome,
        ...(m.payload.matchId !== s.matchId ? { privateState: null } : {}) };
    case 'game.private_state':
      return { ...base, privateState: m.payload.state };
    case 'match.finished':
      return { ...base, outcome: { ...m.payload.outcome, matchId: m.payload.matchId }, deadline: null };
    case 'chat.message':
      if (s.chat.some((c) => c.id === m.payload.id)) return base;
      return { ...base, chat: [...s.chat, m.payload].slice(-MAX_CHAT) };
    case 'room.reaction':
      return { ...base, reactions: [...s.reactions, m.payload].slice(-8) };
    case 'game.action_rejected':
    case 'game.error':
      return { ...base, lastError: { code: m.payload.code, message: m.payload.message, at: now } };
    case 'room.closed':
      return { ...base, status: 'closed', fatal: { code: 'ROOM_CLOSED', message: closedReason(m.payload.reason), at: now } };
    default:
      return base;
  }
}

function closedReason(r: string): string {
  return r === 'kicked' ? 'Bạn đã bị mời ra khỏi phòng' : r === 'left' ? 'Bạn đã rời phòng' : 'Phòng đã đóng';
}

/**
 * Connects to a room: POST join-ticket -> WebSocket(wsPath?ticket=). Reconnects with backoff, a new
 * single-use ticket each time. Pings every 25 s.
 */
export function useRoomSocket(roomId: string | null, asSpectator = false, password?: string) {
  const [state, setState] = useState<RoomSocketState>(initial);
  const wsRef = useRef<WebSocket | null>(null);
  const stopRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!roomId) return;
    let stopped = false;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let pingTimer: ReturnType<typeof setInterval> | undefined;
    const lastVersion = { v: -1 };
    setState(initial);

    const stop = (fatal: RoomError) => {
      stopped = true;
      setState((s) => ({ ...s, status: 'closed', fatal }));
    };
    const retry = () => {
      if (stopped) return;
      setState((s) => (s.status === 'closed' ? s : { ...s, status: 'reconnecting' }));
      const delay = Math.min(15000, 1000 * 2 ** attempt++) * (0.75 + Math.random() * 0.5);
      retryTimer = setTimeout(connect, delay);
    };

    async function connect() {
      if (stopped) return;
      let t: { ticket: string; wsPath: string };
      try {
        const body: Record<string, unknown> = {};
        if (asSpectator) body.asSpectator = true;
        if (password) body.password = password;
        t = await api('/rooms/' + encodeURIComponent(roomId!) + '/join-ticket', { body });
      } catch (e) {
        // 4xx (except 429/401 which redirects) = we may not join: stop. Network/5xx: retry.
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) {
          return stop({ code: e.code, message: e.message, at: Date.now() });
        }
        return retry();
      }
      if (stopped) return;
      const ws = new WebSocket(wsOrigin() + t.wsPath + '?ticket=' + encodeURIComponent(t.ticket));
      wsRef.current = ws;
      ws.onopen = () => {
        attempt = 0;
        setState((s) => ({ ...s, status: 'open' }));
        pingTimer = setInterval(() => sendRaw(ws, 'ping', {}), 25000);
      };
      ws.onmessage = (ev) => {
        let m: ServerMessage;
        try { m = JSON.parse(String(ev.data)); } catch { return; }
        if (m.type === 'room.closed') stopped = true;
        setState((s) => applyMessage(s, m, lastVersion));
      };
      ws.onclose = (ev) => {
        clearInterval(pingTimer);
        if (wsRef.current === ws) wsRef.current = null;
        // 4000-4099: server says do not come back (kicked, banned, room gone).
        if (ev.code >= 4000 && ev.code < 4100) return stop({ code: 'WS_' + ev.code, message: ev.reason || 'Mất quyền vào phòng', at: Date.now() });
        retry();
      };
    }
    void connect();
    stopRef.current = () => {
      stopped = true;
      clearTimeout(retryTimer);
      setState((s) => ({ ...s, status: 'closed' }));
    };

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      wsRef.current?.close(1000);
      wsRef.current = null;
    };
  }, [roomId, asSpectator, password]);

  /** Sends a client message; returns its requestId, or null when not connected. */
  const send = useCallback(<T extends ClientMessage['type']>(type: T, payload: Extract<ClientMessage, { type: T }>['payload']): string | null => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setState((s) => ({ ...s, lastError: { code: 'NOT_CONNECTED', message: 'Đang mất kết nối, thử lại sau', at: Date.now() } }));
      return null;
    }
    return sendRaw(ws, type, payload);
  }, []);

  /** Sends room.leave and stops reconnecting. */
  const leave = useCallback(() => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) sendRaw(ws, 'room.leave', {});
    stopRef.current();
    ws?.close(1000);
  }, []);

  return { ...state, send, leave };
}

function sendRaw(ws: WebSocket, type: string, payload: unknown): string {
  const requestId = crypto.randomUUID();
  ws.send(JSON.stringify({ v: 1, requestId, type, payload }));
  return requestId;
}
