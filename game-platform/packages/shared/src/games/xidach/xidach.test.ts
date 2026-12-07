import { describe, expect, it } from 'vitest';
import { seededRng } from '../../rng';
import { canStand, compare, kindOf, totalOf, xidach, type XiDachState } from './index';

const c = (r: number, suit = 0) => (r - 1) * 4 + suit; // r: 1 = A … 13 = K
const ctx = (now = 0) => ({ now, rng: seededRng(7) });

function table(hands: number[][]): XiDachState {
  const players = hands.map((_, i) => `p${i}`);
  const s = xidach.createInitialState({ playerIds: players, settings: { loops: 1 } }, ctx());
  Object.assign(s, { dealer: 'p0', turn: 'p1', done: [], phase: 'play', deltas: {}, scores: Object.fromEntries(players.map((p) => [p, 0])) });
  s.hands = Object.fromEntries(players.map((p, i) => [p, hands[i]!]));
  return s;
}

describe('xidach', () => {
  it('values aces by hand size', () => {
    expect(totalOf([c(1), c(7)])).toBe(18);
    expect(totalOf([c(1), c(5), c(5)])).toBe(20);
    expect(totalOf([c(1), c(9), c(9)])).toBe(19);
    expect(totalOf([c(1), c(2), c(3), c(4)])).toBe(10);
  });

  it('ranks hands', () => {
    const xiban = [c(1), c(1, 1)], dach = [c(13), c(1)], ngulinh = [c(2), c(2, 1), c(3), c(3, 1), c(4)];
    expect(kindOf(xiban)).toBe('xiban');
    expect(compare(xiban, dach)).toBeGreaterThan(0);
    expect(compare(dach, ngulinh)).toBeGreaterThan(0);
    expect(compare(ngulinh, [c(10), c(10, 1)])).toBeGreaterThan(0);
    expect(compare([c(10), c(10, 1), c(5)], [c(13), c(12), c(9)])).toBe(0);
  });

  it('enforces turn order and the minimum to stand', () => {
    expect(canStand([c(10), c(5)], false)).toBe(false);
    expect(canStand([c(10), c(5)], true)).toBe(true);
    const s = table([[c(10), c(8)], [c(10, 1), c(2)]]);
    expect(xidach.validateAction(s, 'p1', { type: 'stand' }, ctx())).toMatchObject({ ok: false, code: 'TOO_LOW' });
    expect(xidach.validateAction(s, 'p0', { type: 'hit' }, ctx())).toMatchObject({ ok: false, code: 'NOT_YOUR_TURN' });
  });

  it('hides hands until the reveal, then settles', () => {
    let s = table([[c(10), c(7)], [c(10, 1), c(9)]]);
    expect(xidach.getPublicState(s).players[0]!.cards).toBeNull();
    s = xidach.applyAction(s, 'p1', { type: 'stand' }, ctx());
    s = xidach.applyAction(s, 'p0', { type: 'stand' }, ctx());
    expect(s.phase).toBe('reveal');
    expect(s.scores).toEqual({ p0: -1, p1: 1 });
    expect(xidach.getPublicState(s).players[0]!.cards).toHaveLength(2);
  });

  it('plays whole matches on timeouts with a zero-sum score', () => {
    let s = xidach.createInitialState({ playerIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], settings: {} }, ctx());
    for (let i = 0; i < 500 && !s.outcome; i++) s = xidach.onTimeout!(s, ctx(s.deadline!));
    expect(s.outcome).not.toBeNull();
    expect(Object.values(s.scores).reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('ends when only one player stays', () => {
    const s = xidach.onPlayerLeave!(table([[c(2), c(3)], [c(4), c(5)]]), 'p0', ctx());
    expect(s.outcome).toMatchObject({ status: 'WIN', winnerIds: ['p1'] });
  });
});
