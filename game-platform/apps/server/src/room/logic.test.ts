import { describe, expect, it } from 'vitest';
import { MAX_CLIENT_MESSAGE_BYTES } from '@gp/shared';
import { activeSeats, canStart, chatAccess, decideJoin, nextHost, playerOutcomes, pruneJtis, rateCheck, remember, type Seat } from './logic';
import { cleanChat, parseClientMessage } from './messages';

const seat = (userId: string, seatNo: number, extra: Partial<Seat> = {}): Seat => ({ userId, displayName: userId, seatNo, ready: false, ...extra });

describe('decideJoin', () => {
  it('gives a new player the lowest free seat while WAITING', () => {
    expect(decideJoin([seat('a', 0), seat('c', 2)], 'b', 'player', 'WAITING', 4)).toEqual({ role: 'player', seatNo: 1, reconnect: false });
  });
  it('full room -> spectator', () => {
    expect(decideJoin([seat('a', 0), seat('b', 1)], 'c', 'player', 'WAITING', 2)).toEqual({ role: 'spectator' });
  });
  it('duplicate join keeps the same seat (reconnect), even during PLAYING and with a spectator ticket', () => {
    const seats = [seat('a', 0), seat('b', 1)];
    expect(decideJoin(seats, 'b', 'player', 'WAITING', 2)).toEqual({ role: 'player', seatNo: 1, reconnect: true });
    expect(decideJoin(seats, 'b', 'spectator', 'PLAYING', 2)).toEqual({ role: 'player', seatNo: 1, reconnect: true });
  });
  it('unseated player during PLAYING, spectator tickets and players who left -> spectator', () => {
    expect(decideJoin([seat('a', 0)], 'b', 'player', 'PLAYING', 4)).toEqual({ role: 'spectator' });
    expect(decideJoin([seat('a', 0)], 'b', 'spectator', 'WAITING', 4)).toEqual({ role: 'spectator' });
    expect(decideJoin([seat('a', 0, { left: true })], 'a', 'player', 'PLAYING', 4)).toEqual({ role: 'spectator' });
  });
});

describe('host transfer', () => {
  it('keeps the host while seated, else the lowest active seat, else null', () => {
    expect(nextHost([seat('a', 0), seat('b', 1)], 'a')).toBe('a');
    expect(nextHost([seat('c', 2), seat('b', 1)], 'a')).toBe('b');
    expect(nextHost([seat('a', 0, { left: true }), seat('b', 1)], 'a')).toBe('b');
    expect(nextHost([], 'a')).toBeNull();
  });
  it('activeSeats sorts by seat and drops leavers', () => {
    expect(activeSeats([seat('c', 2), seat('a', 0), seat('b', 1, { left: true })]).map((s) => s.userId)).toEqual(['a', 'c']);
  });
});

describe('canStart', () => {
  const meta = { minPlayers: 2, maxPlayers: 4 };
  it('needs enough players and every non-host ready', () => {
    expect(canStart([seat('h', 0)], 'h', meta, 4)).toMatchObject({ ok: false, code: 'BAD_PLAYER_COUNT' });
    expect(canStart([seat('h', 0), seat('b', 1)], 'h', meta, 4)).toMatchObject({ ok: false, code: 'NOT_READY' });
    expect(canStart([seat('h', 0), seat('b', 1, { ready: true })], 'h', meta, 4)).toEqual({ ok: true });
  });
});

describe('chatAccess', () => {
  it('everyone uses all outside PLAYING', () => {
    expect(chatAccess('WAITING', false, undefined)).toEqual({ post: ['all'], read: ['all'] });
    expect(chatAccess('FINISHED', true, ['wolves'])).toEqual({ post: ['all'], read: ['all'] });
  });
  it('PLAYING: players follow the engine, spectators only read dead', () => {
    expect(chatAccess('PLAYING', true, undefined)).toEqual({ post: ['all'], read: ['all'] });
    expect(chatAccess('PLAYING', true, ['all', 'wolves'])).toEqual({ post: ['all', 'wolves'], read: ['all', 'wolves'] });
    expect(chatAccess('PLAYING', false, undefined)).toEqual({ post: [], read: ['dead'] });
  });
});

describe('rateCheck', () => {
  it('limits after 20 in a window, flags abuse after 40, resets with a new window', () => {
    let w;
    const verdicts: string[] = [];
    for (let i = 0; i < 41; i++) {
      const r = rateCheck(w, 1000);
      w = r.win;
      verdicts.push(r.verdict);
    }
    expect(verdicts[19]).toBe('ok');
    expect(verdicts[20]).toBe('limited');
    expect(verdicts[40]).toBe('abuse');
    expect(rateCheck(w, 6000).verdict).toBe('ok');
  });
});

describe('idempotency ring', () => {
  it('keeps the last 50, detects duplicates', () => {
    let ring: string[] = [];
    for (let i = 0; i < 60; i++) ring = remember(ring, `r${i}`);
    expect(ring).toHaveLength(50);
    expect(ring.includes('r9')).toBe(false);
    expect(ring.includes('r59')).toBe(true);
    expect(remember(ring, 'r59')).toHaveLength(50);
  });
});

describe('results and tickets', () => {
  it('maps outcome to WIN/LOSS/DRAW per player', () => {
    expect(playerOutcomes(['a', 'b'], { status: 'WIN', winnerIds: ['b'], reason: 'x' })).toEqual([
      { userId: 'a', outcome: 'LOSS' },
      { userId: 'b', outcome: 'WIN' },
    ]);
    expect(playerOutcomes(['a', 'b'], { status: 'DRAW', winnerIds: [], reason: 'x' }).map((r) => r.outcome)).toEqual(['DRAW', 'DRAW']);
  });
  it('prunes expired jtis', () => {
    expect(pruneJtis({ old: 10, fresh: 100 }, 50_000)).toEqual({ fresh: 100 });
  });
});

describe('parseClientMessage', () => {
  it('accepts valid messages and defaults missing empty payloads', () => {
    expect(parseClientMessage(JSON.stringify({ v: 1, requestId: 'r1', type: 'game.action', payload: { action: { type: 'place', x: 1, y: 2 } } }))).toMatchObject({ ok: true });
    expect(parseClientMessage(JSON.stringify({ v: 1, requestId: 'r2', type: 'room.start' }))).toMatchObject({ ok: true, msg: { payload: {} } });
    expect(parseClientMessage(JSON.stringify({ v: 1, requestId: 'r2b', type: 'room.rematch' }))).toMatchObject({ ok: true, msg: { payload: {} } });
    expect(parseClientMessage(JSON.stringify({ v: 1, requestId: 'r2c', type: 'room.rematch', payload: { instant: true } }))).toMatchObject({ ok: true, msg: { payload: { instant: true } } });
  });
  it('rejects bad shapes, unknown types, binary and oversized messages', () => {
    expect(parseClientMessage('nope')).toEqual({ ok: false, code: 'BAD_MESSAGE' });
    expect(parseClientMessage(JSON.stringify({ v: 1, requestId: 'r3', type: 'room.ready', payload: { ready: 'yes' } }))).toEqual({ ok: false, code: 'BAD_MESSAGE', requestId: 'r3' });
    expect(parseClientMessage(JSON.stringify({ v: 1, requestId: 'r4', type: 'admin.win', payload: {} }))).toMatchObject({ ok: false });
    expect(parseClientMessage(JSON.stringify({ v: 1, requestId: 'r5', type: 'chat.send', payload: { text: 'x', channel: 'Bad Channel' } }))).toMatchObject({ ok: false });
    expect(parseClientMessage(new ArrayBuffer(4))).toEqual({ ok: false, code: 'BAD_MESSAGE' });
    expect(parseClientMessage('x'.repeat(MAX_CLIENT_MESSAGE_BYTES + 1))).toEqual({ ok: false, code: 'TOO_LARGE' });
  });
  it('cleanChat trims and bounds text', () => {
    expect(cleanChat('  hi  ')).toBe('hi');
    expect(cleanChat('   ')).toBeNull();
    expect(cleanChat('x'.repeat(301))).toBeNull();
  });
});
