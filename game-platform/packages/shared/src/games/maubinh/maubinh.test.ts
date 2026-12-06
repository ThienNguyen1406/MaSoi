import { describe, expect, it } from 'vitest';
import { seededRng } from '../../rng';
import {
  autoArrange, DECK, evaluate, findInstant, isFoul, maubinh, scorePair,
  type MaubinhState, type Rows, type Seat,
} from './index';

const A = 'alice', B = 'bob', C = 'carol';
const ctx = (now = 1000, seed = 1) => ({ now, rng: seededRng(seed) });
const h = (s: string) => s.split(' ');
const start = (players = [A, B], settings: Record<string, unknown> = {}, seed = 1) =>
  maubinh.createInitialState({ playerIds: players, settings: maubinh.parseSettings(settings) }, ctx(1000, seed));
const v = (s: string) => evaluate(h(s)).value;
const code = (s: MaubinhState, p: string, a: unknown) => {
  const r = maubinh.validateAction(s, p, a, ctx());
  return r.ok ? 'OK' : r.code;
};
const seat = (r: [string, string, string], instant: Seat['instant'] = null): Seat => {
  const rows = r.map(h) as Rows;
  return { rows, foul: isFoul(rows), instant };
};
/** Give players fixed 13-card hands (no instants). */
const withHands = (s: MaubinhState, hands: Record<string, Rows>): MaubinhState => ({
  ...s,
  hands: Object.fromEntries(Object.entries(hands).map(([p, r]) => [p, r.flat()])),
  instants: Object.fromEntries(Object.keys(hands).map((p) => [p, null])),
});
const arrange = (s: MaubinhState, p: string, rows: Rows, done = true) => {
  const a = { type: 'arrange', rows, done };
  expect(code(s, p, a)).toBe('OK');
  return maubinh.applyAction(s, p, a, ctx(2000));
};

// Fixed non-instant hands: strong and weak.
const STRONG: Rows = [h('AS AH AD AC 2S'), h('KS KH KD 3S 3H'), h('QS QH 4D')]; // tứ quý / cù lũ / đôi Q
const WEAK: Rows = [h('JS TH 8D 6C 5S'), h('JD 9H 7D 6D 4C'), h('TS 9S 2H')]; // mậu thầu x3

describe('maubinh evaluator', () => {
  it('ranks every category in order', () => {
    const hands = [
      '2S 4H 6D 8C TS', '2S 2H 6D 8C TS', '2S 2H 6D 6C TS', '2S 2H 2D 8C TS', '2S 3H 4D 5C 6S',
      '2S 4S 6S 8S TS', '2S 2H 2D 8C 8S', '2S 2H 2D 2C TS', '2S 3S 4S 5S 6S',
    ];
    hands.forEach((x, i) => expect(evaluate(h(x)).cat).toBe(i));
    for (let i = 1; i < hands.length; i++) expect(v(hands[i]!)).toBeGreaterThan(v(hands[i - 1]!));
    expect(evaluate(h('AS KS QS JS TS')).name).toBe('Thùng phá sảnh');
    expect(evaluate(h('2S 2H 6D 6C TS')).name).toBe('Thú');
  });

  it('handles straights, kickers and ties', () => {
    expect(v('AS 2H 3D 4C 5S')).toBeLessThan(v('2S 3H 4D 5C 6S')); // A-2-3-4-5 lowest
    expect(v('AS KH QD JC TS')).toBeGreaterThan(v('KS QH JD TC 9S'));
    expect(evaluate(h('AS KH QD JC 2S')).cat).toBe(0); // no wrap-around
    expect(v('KS KH 9D 5C 3S')).toBe(v('KD KC 9S 5H 3H')); // suits never break ties
    expect(v('KS KH 9D 5C 4S')).toBeGreaterThan(v('KD KC 9S 5H 3H')); // last kicker
    expect(v('3S 3H 3D 2C 2S')).toBeGreaterThan(v('2D 2H 2C AC AS')); // full house by trips
    expect(v('AS AH 2D 2C 3S')).toBeGreaterThan(v('KS KH QD QC AS')); // two pair by top pair
  });

  it('compares 3-card top with 5-card hands', () => {
    expect(evaluate(h('AS AH AD')).cat).toBe(3);
    expect(evaluate(h('AS KS QS')).cat).toBe(0); // no straight/flush in top
    expect(v('KS KH 5D')).toBeLessThan(v('KD KC 5S 3H 2H')); // equal prefix -> top is not stronger
    expect(v('KS KH 5D')).toBeGreaterThan(v('QD QC AS KH 2H'));
  });

  it('detects binh lủng', () => {
    expect(isFoul(STRONG)).toBe(false);
    expect(isFoul([STRONG[1], STRONG[0], STRONG[2]])).toBe(true); // middle beats bottom
    expect(isFoul([h('JS TH 8D 6C 5S'), h('JD 9H 7D 6D 4C'), h('AS AH 2H')])).toBe(true); // pair top over high-card middle
    expect(isFoul([h('KS KH 5D 3C 2S'), h('KD KC 5S 3H 2H'), h('AS QH 4H')])).toBe(false); // equal chi is fine
  });
});

describe('maubinh scoring', () => {
  it('scores chi by chi with bonuses and sập hầm doubling', () => {
    // A wins all three: chi1 tứ quý 4, chi2 cù lũ 2, chi3 1 -> 7, sập x2 = 14
    const r = scorePair(A, { rows: STRONG, foul: false, instant: null }, B, { rows: WEAK, foul: false, instant: null });
    expect(r).toMatchObject({ chi: [1, 1, 1], sap: true, points: 14 });
    const rev = scorePair(B, { rows: WEAK, foul: false, instant: null }, A, { rows: STRONG, foul: false, instant: null });
    expect(rev.points).toBe(-14);
  });

  it('mixed results are not doubled; thùng phá sảnh chi 2 = 10, sám cô chi 3 = 3', () => {
    const a = seat(['9H TH JH QH KH', '2S 3S 4S 5S 6S', '2D 2C 3C']); // TPS / TPS / đôi
    const b = seat(['TS JS QS KS AS', '7S 7H 7D 7C 8S', '5S 5D 5C']); // TPS / tứ quý / sám
    expect(a.foul || b.foul).toBe(false);
    // chi1 b (TPS 5), chi2 a (TPS 10), chi3 b (sám 3) -> 10 - 5 - 3 = 2
    expect(scorePair(A, a, B, b)).toMatchObject({ chi: [-1, 1, -1], sap: false, points: 2 });
    const tie = seat(['JS TH 8D 6C 5S', 'JD 9H 7D 6D 4C', 'TS 9S 2H']);
    const tie2 = seat(['JC TD 8S 6S 5D', 'JH 9C 7S 6H 4D', 'TD 9D 2C']);
    expect(scorePair(A, tie, B, tie2)).toMatchObject({ chi: [0, 0, 0], sap: false, points: 0 });
  });

  it('binh lủng loses all chi as sập hầm; both lủng = 0', () => {
    const foul = seat(['JS TH 8D 6C 5S', 'JD 9H 7D 6D 4C', 'AS AH 2H']);
    expect(foul.foul).toBe(true);
    const r = scorePair(A, foul, B, { rows: WEAK, foul: false, instant: null });
    expect(r).toMatchObject({ chi: [-1, -1, -1], sap: true, points: -6 });
    expect(scorePair(A, foul, B, foul).points).toBe(0);
  });

  it('instant hands beat normal hands and rank among themselves', () => {
    const normal: Seat = { rows: STRONG, foul: false, instant: null };
    const foul = seat(['JS TH 8D 6C 5S', 'JD 9H 7D 6D 4C', 'AS AH 2H']);
    expect(scorePair(A, { ...foul, instant: 'doi6' }, B, normal)).toMatchObject({ instant: true, points: 6 });
    expect(scorePair(A, normal, B, { ...normal, instant: 'rong' }).points).toBe(-24);
    expect(scorePair(A, { ...normal, instant: 'thung3' }, B, { ...normal, instant: 'sanh3' }).points).toBe(6);
    expect(scorePair(A, { ...normal, instant: 'sanh3' }, B, { ...normal, instant: 'sanh3' }).points).toBe(0);
  });

  it('finds instant hands', () => {
    expect(findInstant(h('2S 3H 4D 5C 6S 7H 8D 9C TS JH QD KC AS'))?.kind).toBe('rong');
    expect(findInstant(h('2S 2H 4D 4C 6S 6H 8D 8C TS TH QD QC AS'))?.kind).toBe('doi6');
    const t3 = findInstant(h('2S 5S 7S 9S JS 3H 6H 8H TH KH 4D QD 2D'));
    expect(t3?.kind).toBe('thung3');
    expect(t3?.rows?.map((r) => r.length)).toEqual([5, 5, 3]);
    const s3 = findInstant(h('2S 3H 4D 5C 6S 8H 9D TC JS QH QD KD AC'));
    expect(s3?.kind).toBe('sanh3');
    expect(findInstant(STRONG.flat())).toBeNull();
    expect(findInstant(WEAK.flat())).toBeNull();
  });
});

describe('maubinh autoArrange', () => {
  it('returns a valid arrangement of exactly the hand, fast', () => {
    const rng = seededRng(7);
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) {
      const s = start([A, B, C, 'dan'], {}, rng.int(1e9));
      for (const p of s.players) {
        const rows = autoArrange(s.hands[p]!);
        expect(rows.map((r) => r.length)).toEqual([5, 5, 3]);
        expect([...rows.flat()].sort()).toEqual([...s.hands[p]!].sort());
        expect(isFoul(rows)).toBe(false);
      }
    }
    expect((performance.now() - t0) / 80).toBeLessThan(50); // ms per hand, generous for CI
  });

  it('finds the strong arrangement', () => {
    const rows = autoArrange([...STRONG.flat()].reverse());
    expect(rows.map((r) => evaluate(r).cat)).toEqual([7, 6, 1]);
  });
});

describe('maubinh engine', () => {
  it('parses settings', () => {
    expect(maubinh.parseSettings(undefined)).toEqual({ rounds: 5, arrangeSeconds: 90, revealSeconds: 10, instantWin: true });
    for (const bad of [{ rounds: 0 }, { rounds: 21 }, { arrangeSeconds: 10 }, { revealSeconds: 100 }, { instantWin: 'yes' }])
      expect(() => maubinh.parseSettings(bad)).toThrow();
  });

  it('deals 13 distinct cards each, deterministically from the rng', () => {
    const s = start([A, B, C]);
    const all = s.players.flatMap((p) => s.hands[p]!);
    expect(all).toHaveLength(39);
    expect(new Set(all).size).toBe(39);
    expect(all.every((c) => DECK.includes(c))).toBe(true);
    expect(start([A, B, C]).hands).toEqual(s.hands);
    expect(start([A, B, C], {}, 2).hands).not.toEqual(s.hands);
    expect(s).toMatchObject({ round: 1, phase: 'arrange', deadline: 1000 + 90_000 });
  });

  it('hides hands and arrangements until reveal', () => {
    let s = withHands(start(), { [A]: STRONG, [B]: WEAK });
    s = arrange(s, A, STRONG);
    const pub = JSON.stringify(maubinh.getPublicState(s));
    for (const c of [...STRONG.flat(), ...WEAK.flat()]) expect(pub).not.toContain(`"${c}"`);
    expect(maubinh.getPublicState(s).done).toEqual([A]);
    expect(maubinh.getPrivateState(s, A)).toMatchObject({ rows: STRONG, done: true });
    expect(maubinh.getPrivateState(s, B)).toMatchObject({ rows: null, done: false, hand: WEAK.flat() });
    expect(maubinh.getPrivateState(s, 'eve')).toBeNull();
  });

  it('validates actions without mutating', () => {
    const s = withHands(start(), { [A]: STRONG, [B]: WEAK });
    const snap = JSON.stringify(s);
    expect(code(s, A, { type: 'arrange', rows: [STRONG[0], STRONG[1], STRONG[2]] })).toBe('OK');
    expect(code(s, A, { type: 'arrange', rows: [STRONG[0].slice(0, 4), [...STRONG[1], STRONG[0][4]!], STRONG[2]] })).toBe('BAD_ROWS');
    expect(code(s, A, { type: 'arrange', rows: [STRONG[0], STRONG[1], [WEAK[2][0]!, ...STRONG[2].slice(1)]] })).toBe('NOT_YOUR_CARDS');
    expect(code(s, A, { type: 'arrange', rows: [STRONG[0], STRONG[1], [STRONG[1][0]!, ...STRONG[2].slice(1)]] })).toBe('NOT_YOUR_CARDS');
    expect(code(s, 'eve', { type: 'arrange', rows: STRONG })).toBe('NOT_A_PLAYER');
    for (const bad of [null, {}, { type: 'arrange' }, { type: 'arrange', rows: [[], []] }, { type: 'nuke' }])
      expect(code(s, A, bad)).toBe('BAD_ACTION');
    expect(JSON.stringify(s)).toBe(snap);
  });

  it('can change until all are done, then reveals and scores', () => {
    let s = withHands(start(), { [A]: STRONG, [B]: WEAK });
    s = arrange(s, A, [STRONG[1], STRONG[0], STRONG[2]]); // lủng, done
    s = arrange(s, A, STRONG, false); // changed mind, un-done
    expect(s.done).toEqual([]);
    s = arrange(s, A, STRONG);
    expect(s.phase).toBe('arrange');
    s = arrange(s, B, WEAK);
    expect(s).toMatchObject({ phase: 'reveal', deadline: 2000 + 10_000, totals: { [A]: 14, [B]: -14 } });
    expect(s.lastResult?.players[A]).toMatchObject({ rows: STRONG, foul: false });
    expect(code(s, A, { type: 'arrange', rows: STRONG })).toBe('NOT_ARRANGE_PHASE');
    expect(JSON.stringify(maubinh.getPublicState(s))).toContain('"AS"'); // revealed now
    const n = maubinh.onTimeout!(s, ctx(12_000));
    expect(n).toMatchObject({ round: 2, phase: 'arrange', done: [], lastResult: s.lastResult, deadline: 12_000 + 90_000 });
  });

  it('timeout auto-arranges missing and fouled arrangements, keeps a saved valid one', () => {
    let s = withHands(start([A, B, C]), { [A]: STRONG, [B]: WEAK, [C]: [h('2C 3C 4C 5C 7D'), h('8S 9S TD JC QC'), h('KS 3D 4S')] });
    s = arrange(s, A, [STRONG[1], STRONG[0], STRONG[2]], false); // lủng, not done -> auto
    s = arrange(s, B, WEAK, false); // valid, not done -> kept
    expect(maubinh.onTimeout!(s, ctx(5000))).toBe(s); // before the deadline: nothing
    const r = maubinh.onTimeout!(s, ctx(s.deadline!));
    expect(r.phase).toBe('reveal');
    expect(r.rows[A]!.map((x) => evaluate(x).cat)).toEqual([7, 6, 1]);
    expect(r.rows[B]).toEqual(WEAK);
    expect(isFoul(r.rows[C]!)).toBe(false);
    const d = r.lastResult!.delta;
    expect(d[A]! + d[B]! + d[C]!).toBe(0); // zero-sum
    expect(r.lastResult!.pairs).toHaveLength(3);
  });

  it('plays a fixed number of rounds and picks the highest total', () => {
    let s = start([A, B], { rounds: 2 });
    for (let round = 1; round <= 2; round++) {
      s = withHands(s, { [A]: STRONG, [B]: WEAK });
      expect(s.round).toBe(round);
      s = arrange(s, B, WEAK);
      s = arrange(s, A, STRONG);
      if (round < 2) s = maubinh.onTimeout!(s, ctx(s.deadline!));
    }
    expect(s).toMatchObject({ phase: 'finished', deadline: null, totals: { [A]: 28, [B]: -28 } });
    expect(s.history.map((x) => x.delta[A])).toEqual([14, 14]);
    expect(maubinh.checkOutcome(s)).toEqual({ status: 'WIN', winnerIds: [A], scores: { [A]: 28, [B]: -28 }, reason: 'rounds_complete' });
    expect(maubinh.nextDeadline!(s)).toBeNull();
    expect(code(s, A, { type: 'arrange', rows: STRONG })).toBe('GAME_OVER');
  });

  it('all tied is a DRAW; a tie at the top shares the win', () => {
    const same: Rows = [h('JC TD 8S 6S 5D'), h('JH 9C 7S 6H 4D'), h('TC 9D 2C')];
    let s = withHands(start([A, B], { rounds: 1 }), { [A]: WEAK, [B]: same });
    s = arrange(arrange(s, A, WEAK), B, same);
    expect(maubinh.checkOutcome(s)).toMatchObject({ status: 'DRAW', winnerIds: [] });

    // A and B hold identical fixture hands (each hand is only checked against its owner)
    let t = withHands(start([A, B, C], { rounds: 1 }), { [A]: STRONG, [B]: STRONG, [C]: WEAK });
    t = arrange(arrange(arrange(t, A, STRONG), B, STRONG), C, WEAK);
    expect(maubinh.checkOutcome(t)).toMatchObject({ status: 'WIN', winnerIds: [A, B] });
  });

  it('instant win replaces normal scoring; setting off disables it', () => {
    const dragon = h('2S 3H 4D 5C 6S 7H 8D 9C TS JH QD KC AS');
    const rows: Rows = [dragon.slice(0, 5), dragon.slice(5, 10), dragon.slice(10)];
    let s = withHands(start(), { [A]: rows, [B]: STRONG });
    s = { ...s, instants: { [A]: findInstant(dragon), [B]: null } };
    expect(maubinh.getPrivateState(s, A)?.instant).toBe('rong');
    s = arrange(arrange(s, A, rows), B, STRONG);
    expect(s.totals).toEqual({ [A]: 24, [B]: -24 });
    expect(s.lastResult?.players[A]).toMatchObject({ instant: 'rong', foul: false });
    const off = start([A, B], { instantWin: false });
    expect(Object.values(off.instants).every((x) => x === null)).toBe(true);
  });

  it('a leaver forfeits (lủng) and the game ends when one remains', () => {
    let s = withHands(start([A, B, C]), { [A]: STRONG, [B]: WEAK, [C]: [h('2C 3C 4C 5C 7D'), h('8S 9S TD JC QC'), h('KS 3D 4S')] });
    s = arrange(s, A, STRONG);
    s = arrange(s, B, WEAK);
    s = maubinh.onPlayerLeave!(s, C, ctx(3000)); // A and B done -> reveal now
    expect(s.phase).toBe('reveal');
    expect(s.lastResult?.players[C]).toMatchObject({ forfeit: true, foul: true, rows: null });
    expect(s.lastResult?.delta[C]).toBeLessThan(0);
    expect(code(s, C, { type: 'arrange', rows: STRONG })).toBe('PLAYER_LEFT');
    s = maubinh.onTimeout!(s, ctx(s.deadline!));
    expect(s.instants[C]).toBeNull();
    const end = maubinh.onPlayerLeave!(s, B, ctx(20_000));
    expect(maubinh.checkOutcome(end)).toMatchObject({ status: 'WIN', winnerIds: [A], reason: 'left' });
    expect(maubinh.onPlayerLeave!(end, A, ctx())).toBe(end);
  });
});
