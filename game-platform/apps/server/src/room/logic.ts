/** Pure room rules used by the GameRoom DO (no Cloudflare bindings, unit-tested in logic.test.ts). */
import type { GameOutcome, GameMeta, RoomStatus } from '@gp/shared';

export interface Seat {
  userId: string;
  displayName: string;
  seatNo: number;
  ready: boolean;
  /** Left mid-match: keeps the seat for the match record, no longer plays. */
  left?: boolean;
}

export type JoinResult = { role: 'player'; seatNo: number; reconnect: boolean } | { role: 'spectator' };

/** Join policy: seated user -> same seat; player ticket + WAITING + free seat -> lowest free seat; otherwise spectator. */
export function decideJoin(seats: Seat[], userId: string, ticketRole: 'player' | 'spectator', status: RoomStatus, maxPlayers: number): JoinResult {
  const mine = seats.find((s) => s.userId === userId);
  if (mine && !mine.left) return { role: 'player', seatNo: mine.seatNo, reconnect: true };
  if (mine || ticketRole !== 'player' || status !== 'WAITING') return { role: 'spectator' };
  const taken = new Set(seats.map((s) => s.seatNo));
  for (let n = 0; n < maxPlayers; n++) if (!taken.has(n)) return { role: 'player', seatNo: n, reconnect: false };
  return { role: 'spectator' };
}

/** Players still in the game, in seat order. */
export const activeSeats = (seats: Seat[]): Seat[] => seats.filter((s) => !s.left).sort((a, b) => a.seatNo - b.seatNo);

/** Host after `seats` changed: keeps the current host if still active, else the lowest active seat, else null. */
export function nextHost(seats: Seat[], currentHost: string): string | null {
  const active = activeSeats(seats);
  return active.some((s) => s.userId === currentHost) ? currentHost : (active[0]?.userId ?? null);
}

export type Check = { ok: true } | { ok: false; code: string; message: string };

export function canStart(seats: Seat[], hostUserId: string, meta: Pick<GameMeta, 'minPlayers' | 'maxPlayers'>, maxPlayers: number): Check {
  const active = activeSeats(seats);
  if (active.length < meta.minPlayers || active.length > Math.min(meta.maxPlayers, maxPlayers))
    return { ok: false, code: 'BAD_PLAYER_COUNT', message: `Cần ${meta.minPlayers}–${meta.maxPlayers} người chơi` };
  if (active.some((s) => s.userId !== hostUserId && !s.ready)) return { ok: false, code: 'NOT_READY', message: 'Chưa phải ai cũng sẵn sàng' };
  return { ok: true };
}

/**
 * Chat channels a user may post to / read. Outside PLAYING everyone uses 'all'.
 * During PLAYING: seated players get the engine's channels (default ['all']); spectators read 'dead' only and cannot post.
 */
export function chatAccess(status: RoomStatus, isActivePlayer: boolean, engineChannels: string[] | undefined): { post: string[]; read: string[] } {
  if (status !== 'PLAYING') return { post: ['all'], read: ['all'] };
  if (!isActivePlayer) return { post: [], read: ['dead'] };
  const ch = engineChannels ?? ['all'];
  return { post: ch, read: ch };
}

/** Fixed-window rate limit: 'ok', 'limited' (reject this message) or 'abuse' (close the socket). */
export interface RateWindow { start: number; count: number }
export function rateCheck(win: RateWindow | undefined, now: number, limit = 20, windowMs = 5000): { win: RateWindow; verdict: 'ok' | 'limited' | 'abuse' } {
  const w = !win || now - win.start >= windowMs ? { start: now, count: 0 } : { ...win };
  w.count++;
  return { win: w, verdict: w.count <= limit ? 'ok' : w.count <= limit * 2 ? 'limited' : 'abuse' };
}

/** Remember the last `max` processed requestIds (oldest dropped). Returns a new array. */
export function remember(ring: string[], requestId: string, max = 50): string[] {
  return [...ring.filter((r) => r !== requestId), requestId].slice(-max);
}

/** Per-player result rows for D1. */
export function playerOutcomes(playerIds: string[], outcome: GameOutcome): { userId: string; outcome: 'WIN' | 'LOSS' | 'DRAW' }[] {
  const winners = new Set(outcome.winnerIds);
  return playerIds.map((userId) => ({
    userId,
    outcome: outcome.status === 'DRAW' ? 'DRAW' : winners.has(userId) ? 'WIN' : 'LOSS',
  }));
}

/** Drop expired ticket jtis (exp in epoch seconds). */
export function pruneJtis(jtis: Record<string, number>, nowMs: number): Record<string, number> {
  return Object.fromEntries(Object.entries(jtis).filter(([, exp]) => exp * 1000 >= nowMs));
}
