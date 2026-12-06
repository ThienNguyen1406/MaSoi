import { describe, expect, it } from 'vitest';
import { seededRng } from '../../rng';
import { caro, type CaroState } from './index';

const A = 'alice', B = 'bob';
const ctx = (now = 1000) => ({ now, rng: seededRng(1) });
const start = (settings: Record<string, unknown> = {}) =>
  caro.createInitialState({ playerIds: [A, B], settings: caro.parseSettings(settings) }, ctx());

/** Play [x,y] moves alternately (A first), asserting each is valid. */
function play(state: CaroState, moves: [number, number][]): CaroState {
  for (const [x, y] of moves) {
    const p = state.turn!;
    const action = { type: 'place', x, y };
    expect(caro.validateAction(state, p, action, ctx())).toEqual({ ok: true });
    state = caro.applyAction(state, p, action, ctx());
  }
  return state;
}

/** Interleave X's line moves with O's filler moves. */
const line = (xs: [number, number][], os: [number, number][]) => xs.flatMap((m, i) => (os[i] ? [m, os[i]!] : [m]));
const code = (s: CaroState, p: string, a: unknown) => {
  const r = caro.validateAction(s, p, a, ctx());
  return r.ok ? 'OK' : r.code;
};

describe('caro', () => {
  it('parses settings', () => {
    expect(caro.parseSettings(undefined)).toEqual({ size: 15, turnSeconds: 0 });
    expect(caro.parseSettings({ size: 19, turnSeconds: 30 })).toEqual({ size: 19, turnSeconds: 30 });
    for (const bad of [{ size: 9 }, { size: 20 }, { turnSeconds: 5 }, { turnSeconds: 121 }, { size: 'x' }])
      expect(() => caro.parseSettings(bad)).toThrow();
  });

  it.each([
    ['horizontal', [[3, 7], [4, 7], [5, 7], [6, 7], [7, 7]]],
    ['vertical', [[2, 3], [2, 4], [2, 5], [2, 6], [2, 7]]],
    ['diagonal \\', [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]]],
    ['diagonal /', [[9, 1], [8, 2], [7, 3], [6, 4], [5, 5]]],
  ] as [string, [number, number][]][])('%s five wins', (_n, xs) => {
    const s = play(start(), line(xs, [[0, 14], [1, 14], [2, 14], [3, 14]]));
    expect(caro.checkOutcome(s)).toMatchObject({ status: 'WIN', winnerIds: [A], reason: 'five_in_row' });
    expect(s.winLine?.length).toBe(5);
    expect(s.turn).toBeNull();
    expect(code(s, B, { type: 'place', x: 0, y: 0 })).toBe('GAME_OVER');
  });

  it('four is not a win', () => {
    const s = play(start(), line([[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 5], [1, 5], [2, 5]]));
    expect(caro.checkOutcome(s)).toBeNull();
  });

  it('overline (6) wins and reports the whole run', () => {
    // X: 0,1,2 and 4,5 on row 0, then fills 3 -> six in a row
    const s = play(start(), line([[0, 0], [1, 0], [2, 0], [4, 0], [5, 0], [3, 0]], [[0, 5], [1, 5], [2, 5], [3, 6], [4, 6]]));
    expect(caro.checkOutcome(s)?.winnerIds).toEqual([A]);
    expect(s.winLine).toHaveLength(6);
  });

  it('wins along the board edge and corner (O wins too)', () => {
    const s = play(start({ size: 10 }), [[0, 0], [9, 5], [0, 1], [9, 6], [0, 2], [9, 7], [5, 5], [9, 8], [5, 6], [9, 9]]);
    expect(caro.checkOutcome(s)).toMatchObject({ status: 'WIN', winnerIds: [B] });
    expect(s.winLine).toContainEqual([9, 9]);
  });

  it('rejects out-of-turn, occupied, out of bounds, non-player, malformed — without mutating', () => {
    const s = play(start(), [[7, 7]]);
    const snap = JSON.stringify(s);
    expect(code(s, A, { type: 'place', x: 0, y: 0 })).toBe('NOT_YOUR_TURN');
    expect(code(s, B, { type: 'place', x: 7, y: 7 })).toBe('CELL_TAKEN');
    expect(code(s, B, { type: 'place', x: 15, y: 0 })).toBe('OUT_OF_BOUNDS');
    expect(code(s, B, { type: 'place', x: -1, y: 0 })).toBe('OUT_OF_BOUNDS');
    expect(code(s, 'eve', { type: 'place', x: 0, y: 0 })).toBe('NOT_A_PLAYER');
    expect(code(s, 'eve', { type: 'resign' })).toBe('NOT_A_PLAYER');
    for (const bad of [null, 'place', {}, { type: 'place', x: 1.5, y: 0 }, { type: 'place', x: '1', y: 0 }, { type: 'nuke' }])
      expect(code(s, B, bad)).toBe('BAD_ACTION');
    expect(JSON.stringify(s)).toBe(snap);
  });

  it('applyAction does not mutate its input', () => {
    const s = start();
    const snap = JSON.stringify(s);
    caro.applyAction(s, A, { type: 'place', x: 1, y: 1 }, ctx());
    expect(JSON.stringify(s)).toBe(snap);
  });

  it('draw on a full board', () => {
    // size 4 bypasses parseSettings (no five fits) just to fill the board quickly
    let s = caro.createInitialState({ playerIds: [A, B], settings: { size: 10 } }, ctx());
    s = { ...s, size: 4, board: '.'.repeat(16) };
    const moves: [number, number][] = [];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) moves.push([x, y]);
    s = play(s, moves);
    expect(caro.checkOutcome(s)).toMatchObject({ status: 'DRAW', winnerIds: [], reason: 'board_full' });
  });

  it('resign: either player, any turn', () => {
    const s = start();
    expect(code(s, B, { type: 'resign' })).toBe('OK');
    expect(caro.checkOutcome(caro.applyAction(s, B, { type: 'resign' }, ctx()))).toMatchObject({ winnerIds: [A], reason: 'resign' });
  });

  it('turn clock: deadline per move, timeout = loss for the player to move', () => {
    let s = start({ turnSeconds: 10 });
    expect(caro.nextDeadline!(s)).toBe(11_000);
    s = caro.applyAction(s, A, { type: 'place', x: 0, y: 0 }, ctx(5000));
    expect(caro.nextDeadline!(s)).toBe(15_000);
    expect(caro.onTimeout!(s, ctx(14_999))).toBe(s); // early alarm: no-op
    const t = caro.onTimeout!(s, ctx(15_000));
    expect(caro.checkOutcome(t)).toMatchObject({ winnerIds: [A], reason: 'timeout' });
    expect(caro.nextDeadline!(t)).toBeNull();
    expect(caro.nextDeadline!(start())).toBeNull();
  });

  it('leave = forfeit; spectator leave ignored', () => {
    const s = start();
    expect(caro.onPlayerLeave!(s, 'eve', ctx())).toBe(s);
    expect(caro.checkOutcome(caro.onPlayerLeave!(s, A, ctx()))).toMatchObject({ winnerIds: [B], reason: 'left' });
  });

  it('state is JSON round-trippable and private state is null', () => {
    const s = play(start(), [[1, 2]]);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    expect(caro.getPrivateState(s, A)).toBeNull();
    expect(caro.getPublicState(s).lastMove).toEqual([1, 2]);
  });
});
