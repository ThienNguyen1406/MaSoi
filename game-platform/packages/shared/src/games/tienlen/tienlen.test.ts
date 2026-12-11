import { describe, expect, it } from 'vitest';
import { seededRng } from '../../rng';
import { beats, comboOf, instantWinOf, tienlen, type TienLenState } from './index';

const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
const SUITS = 's c d h';
/** '3s' -> card id. Suits s<c<d<h (♠♣♦♥). */
const c = (t: string) => RANKS.indexOf(t.slice(0, -1)) * 4 + SUITS.split(' ').indexOf(t.slice(-1));
const cs = (t: string) => t.split(' ').map(c);
const combo = (t: string) => comboOf(cs(t));

const [A, B, C, D] = ['a', 'b', 'c', 'd'];
const ctx = (now = 1000) => ({ now, rng: seededRng(7) });

/** Fresh 4-player state with chosen hands; `turn` leads with no opening constraint unless given. */
function setup(hands: Record<string, string>, extra: Partial<TienLenState> = {}): TienLenState {
  const players = Object.keys(hands);
  const s = tienlen.createInitialState({ playerIds: players, settings: tienlen.parseSettings({ instantWin: false }) }, ctx());
  return { ...s, hands: Object.fromEntries(players.map((p) => [p, cs(hands[p]!)])), turn: players[0]!, mustInclude: null, ...extra };
}
const code = (s: TienLenState, p: string, a: unknown) => {
  const r = tienlen.validateAction(s, p, a, ctx());
  return r.ok ? 'OK' : r.code;
};
function act(s: TienLenState, p: string, a: { type: 'play'; cards: string } | { type: 'pass' }): TienLenState {
  const action = a.type === 'pass' ? a : { type: 'play', cards: cs(a.cards) };
  expect(code(s, p, action)).toBe('OK');
  return tienlen.applyAction(s, p, action, ctx());
}
const play = (cards: string) => ({ type: 'play' as const, cards });
const pass = { type: 'pass' as const };

describe('tienlen combos', () => {
  it('detects combos', () => {
    expect(combo('7h')).toMatchObject({ type: 'single', len: 1, top: c('7h') });
    expect(combo('7s 7d')?.type).toBe('pair');
    expect(combo('7s 7d 7h')?.type).toBe('triple');
    expect(combo('7s 7c 7d 7h')?.type).toBe('four');
    expect(combo('5s 3h 4d')).toMatchObject({ type: 'straight', len: 3, top: c('5s') });
    expect(combo('10s Js Qd Kc As')).toMatchObject({ type: 'straight', len: 5 });
    expect(combo('3s 3c 4d 4h 5s 5h')).toMatchObject({ type: 'dstraight', len: 6, top: c('5h') });
    expect(combo('3s 3c 4d 4h 5s 5h 6s 6c')).toMatchObject({ type: 'dstraight', len: 8 });
    for (const bad of ['7s 8s', 'Qs Ks As 2s', 'As 2s 3s', '3s 4s 6s', '3s 3c 4d 4h', '3s 3c 4d 4h 6s 6h', 'As As', '3s 3c 3d 4s'])
      expect(combo(bad)).toBeNull();
  });

  it('beats same type/length by top card, suit breaks ties', () => {
    expect(beats(combo('7s')!, combo('7h')!)).toBe(true);
    expect(beats(combo('7h')!, combo('7s')!)).toBe(false);
    expect(beats(combo('As')!, combo('2s')!)).toBe(true);
    expect(beats(combo('3s 4s 5s')!, combo('3h 4h 5h')!)).toBe(true);
    expect(beats(combo('3s 4s 5s')!, combo('4s 5s 6s 7s')!)).toBe(false);
    expect(beats(combo('9s 9c')!, combo('10s 10c 10d')!)).toBe(false);
    expect(beats(combo('7s 7c 7d 7h')!, combo('8s 8c 8d 8h')!)).toBe(true);
  });

  it('chặt heo', () => {
    const three = combo('3s 3c 4d 4h 5s 5h')!, four = combo('9s 9c 9d 9h')!, fourPairs = combo('6s 6c 7d 7h 8s 8h 9s 9d')!;
    expect(beats(combo('2h')!, three)).toBe(true);
    expect(beats(combo('2s 2h')!, three)).toBe(false);
    expect(beats(combo('7s')!, three)).toBe(false);
    for (const p of ['2h', '2s 2h']) expect(beats(combo(p)!, four)).toBe(true);
    expect(beats(three, four)).toBe(true);
    expect(beats(combo('As Ah')!, four)).toBe(false);
    for (const p of [combo('2h')!, combo('2s 2h')!, three, four]) expect(beats(p, fourPairs)).toBe(true);
    expect(beats(four, three)).toBe(false);
  });

  it('tới trắng', () => {
    expect(instantWinOf(cs('2s 2c 2d 2h 3s 4s 5s 6s 7s 8s 9s 10s Js'))).toBe('four2');
    expect(instantWinOf(cs('3s 4s 5s 6s 7s 8s 9s 10s Js Qs Ks Ac 2h'))).toBe('dragon');
    expect(instantWinOf(cs('3s 3c 5s 5c 7s 7c 9s 9c Js Jc Ks Kc 2h'))).toBe('sixPairs');
    expect(instantWinOf(cs('3s 3c 4s 4c 5s 5c 6s 6c 7s 7c 9s Jd 2h'))).toBe('fivePairRun');
    expect(instantWinOf(cs('3s 3c 4s 4c 5s 5c 6s 6c 7s 9c 10s Jd 2h'))).toBeNull();
  });
});

describe('tienlen game', () => {
  it('deals deterministically with seededRng, 13 each, opener holds 3♠', () => {
    const mk = () => tienlen.createInitialState({ playerIds: [A, B, C, D], settings: tienlen.parseSettings({ instantWin: false }) }, ctx());
    const s = mk();
    expect(mk()).toEqual(s);
    expect(new Set(Object.values(s.hands).flat()).size).toBe(52);
    for (const p of [A, B, C, D]) expect(s.hands[p]).toHaveLength(13);
    expect(s.mustInclude).toBe(c('3s'));
    expect(s.hands[s.turn!]).toContain(c('3s'));
    expect(s.deadline).toBe(1000 + 30_000);
  });

  it('parses settings with defaults', () => {
    expect(tienlen.parseSettings(undefined)).toEqual({ turnSeconds: 30, instantWin: true });
    expect(tienlen.parseSettings({ turnSeconds: 0, instantWin: false })).toEqual({ turnSeconds: 0, instantWin: false });
    for (const bad of [{ turnSeconds: 5 }, { turnSeconds: 200 }, { instantWin: 'yes' }]) expect(() => tienlen.parseSettings(bad)).toThrow();
  });

  it('opening play must include the lowest card (3♠)', () => {
    const s = setup({ [A]: '3s 4s 5s 9h', [B]: '6s 7s', [C]: '8s 8c', [D]: '10s Js' }, { mustInclude: c('3s') });
    expect(code(s, A, { type: 'play', cards: cs('9h') })).toBe('MUST_INCLUDE_LOWEST');
    expect(code(s, A, { type: 'pass' })).toBe('CANNOT_PASS');
    const s2 = act(s, A, play('3s 4s 5s'));
    expect(s2.mustInclude).toBeNull();
    expect(s2.turn).toBe(B);
  });

  it('validates turn, ownership, combo and beating without mutating', () => {
    const s = act(setup({ [A]: '7s 9h', [B]: '6s 8s 8c 2h', [C]: '3c', [D]: '4c' }), A, play('7s'));
    const snap = JSON.stringify(s);
    expect(code(s, A, { type: 'play', cards: cs('9h') })).toBe('NOT_YOUR_TURN');
    expect(code(s, B, { type: 'play', cards: cs('9h') })).toBe('CARD_NOT_IN_HAND');
    expect(code(s, B, { type: 'play', cards: [c('8s'), c('8s')] })).toBe('CARD_NOT_IN_HAND');
    expect(code(s, B, { type: 'play', cards: cs('6s') })).toBe('CANNOT_BEAT');
    expect(code(s, B, { type: 'play', cards: cs('8s 8c') })).toBe('CANNOT_BEAT');
    expect(code(s, B, { type: 'play', cards: cs('6s 8s') })).toBe('INVALID_COMBO');
    expect(code(s, 'eve', pass)).toBe('NOT_A_PLAYER');
    for (const bad of [null, {}, { type: 'play', cards: [] }, { type: 'play', cards: [52] }, { type: 'play', cards: [1.5] }, { type: 'nuke' }])
      expect(code(s, B, bad)).toBe('BAD_ACTION');
    expect(JSON.stringify(s)).toBe(snap);
    expect(code(s, B, { type: 'play', cards: cs('8s') })).toBe('OK');
  });

  it('passing locks you out until the trick resets; last player leads freely', () => {
    let s = setup({ [A]: '5s 9h Kh', [B]: '6s 10s', [C]: '3c 7c', [D]: '4c 8c' });
    s = act(s, A, play('5s'));
    s = act(s, B, play('6s'));
    s = act(s, C, pass);
    s = act(s, D, play('8c'));
    expect(s.turn).toBe(A); // C is locked out, so D -> A -> B
    s = act(s, A, play('9h'));
    expect(s.turn).toBe(B);
    s = act(s, B, pass);
    expect(s.turn).toBe(D); // C skipped
    expect(code(s, C, { type: 'play', cards: cs('7c') })).toBe('NOT_YOUR_TURN');
    s = act(s, D, pass);
    expect(s.pile).toBeNull();
    expect(s.passed).toEqual([]);
    expect(s.turn).toBe(A);
    expect(tienlen.getPublicState(s).lastEvent).toEqual({ kind: 'reset', by: A });
    s = act(s, A, play('Kh')); // free lead: any combo
    expect(s.pile?.by).toBe(A);
  });

  it('chặt heo in play', () => {
    let s = setup({ [A]: '2h 3s', [B]: '4s 4c 5d 5h 6s 6c 9h', [C]: '7c', [D]: '8c' });
    s = act(s, A, play('2h'));
    s = act(s, B, play('4s 4c 5d 5h 6s 6c'));
    expect(s.lastEvent).toMatchObject({ kind: 'play', by: B, chop: true });
  });

  it('finishing order, trick passes on when the owner went out, outcome = first finisher', () => {
    let s = setup({ [A]: 'Ah', [B]: '3s 4s', [C]: '5c 6c', [D]: '7c 8c' });
    s = act(s, A, play('Ah'));
    expect(s.finished).toEqual([A]);
    expect(s.turn).toBe(B);
    s = act(s, B, pass);
    s = act(s, C, pass);
    s = act(s, D, pass);
    expect(s.pile).toBeNull();
    expect(s.turn).toBe(B); // next active seat after the finisher
    s = act(s, B, play('4s'));
    s = act(s, C, play('6c'));
    s = act(s, D, pass);
    s = act(s, B, pass);
    expect(s.turn).toBe(C);
    s = act(s, C, play('5c'));
    expect(s.finished).toEqual([A, C]);
    s = act(s, D, play('8c'));
    s = act(s, B, pass);
    s = act(s, D, play('7c'));
    const out = tienlen.checkOutcome(s)!;
    expect(out).toMatchObject({ status: 'WIN', winnerIds: [A], reason: 'finished' });
    expect(out.scores?.[A]).toBeGreaterThan(0);
    expect((out.scores?.[B] ?? 0) + (out.scores?.[C] ?? 0) + (out.scores?.[D] ?? 0)).toBeLessThan(0);
    expect(tienlen.getPublicState(s).ranking).toEqual([A, C, D, B]);
    expect(s.turn).toBeNull();
    expect(tienlen.nextDeadline!(s)).toBeNull();
    expect(code(s, B, pass)).toBe('GAME_OVER');
  });

  it('timeout: auto-pass when following, lowest single when leading', () => {
    let s = setup({ [A]: '9s 5h Kd', [B]: '6s', [C]: '7c', [D]: '8c' }, { deadline: 5000 });
    expect(tienlen.onTimeout!(s, ctx(4999))).toBe(s);
    s = tienlen.onTimeout!(s, ctx(5000));
    expect(s.pile?.cards).toEqual(cs('5h'));
    expect(s.turn).toBe(B);
    expect(s.deadline).toBe(5000 + 30_000);
    s = tienlen.onTimeout!(s, ctx(35_000));
    expect(s.passed).toEqual([B]);
    expect(s.lastEvent).toEqual({ kind: 'pass', by: B, auto: true });
  });

  it('later matches: previous winner leads freely, else the lowest-card holder', () => {
    const mk = (previousWinnerId: string) =>
      tienlen.createInitialState({ playerIds: [A, B, C, D], settings: tienlen.parseSettings({ instantWin: false }), previousWinnerId }, ctx());
    for (const p of [A, B, C, D]) expect(mk(p)).toMatchObject({ turn: p, mustInclude: null });
    const gone = mk('left-the-room');
    expect(gone.mustInclude).toBeNull();
    expect(gone.hands[gone.turn!]).toContain(c('3s'));
  });

  it('timeout on the opening play includes 3♠', () => {
    const s = tienlen.createInitialState({ playerIds: [A, B, C, D], settings: tienlen.parseSettings({ instantWin: false }) }, ctx());
    const t = tienlen.onTimeout!(s, ctx(s.deadline!));
    expect(t.pile?.cards).toEqual([c('3s')]);
  });

  it('leaver is ranked last and play continues; ends when one remains', () => {
    let s = setup({ [A]: '5s 9h', [B]: '6s', [C]: '7c 8d', [D]: '8c Kh' });
    s = act(s, A, play('5s'));
    s = tienlen.onPlayerLeave!(s, B, ctx()); // B was to move
    expect(s.turn).toBe(C);
    expect(tienlen.getPublicState(s).players.find((p) => p.id === B)).toMatchObject({ left: true });
    expect(tienlen.getPrivateState(s, B)).toBeNull();
    s = tienlen.onPlayerLeave!(s, D, ctx());
    expect(s.turn).toBe(C);
    s = tienlen.onPlayerLeave!(s, C, ctx());
    expect(tienlen.checkOutcome(s)).toMatchObject({ winnerIds: [A], reason: 'left' });
    expect(tienlen.getPublicState(s).ranking).toEqual([A, C, D, B]);
  });

  it('trick resets when its owner left and the rest passed', () => {
    let s = setup({ [A]: '5s 9h', [B]: '6s 3c', [C]: '7c 3d' });
    s = act(s, A, play('5s'));
    s = act(s, B, play('6s'));
    s = tienlen.onPlayerLeave!(s, B, ctx());
    s = act(s, C, pass);
    s = act(s, A, pass);
    expect(s.pile).toBeNull();
    expect(s.turn).toBe(C); // next active seat after the leaver
  });

  it('public state hides hands; private shows own sorted hand', () => {
    const s = tienlen.createInitialState({ playerIds: [A, B], settings: tienlen.parseSettings({ instantWin: false }) }, ctx());
    const pub = JSON.stringify(tienlen.getPublicState(s));
    expect(pub).not.toContain('hands');
    expect(tienlen.getPublicState(s).players.map((p) => p.count)).toEqual([13, 13]);
    const mine = tienlen.getPrivateState(s, A)!.hand;
    expect(mine).toEqual([...s.hands[A]!].sort((x, y) => x - y));
    expect(tienlen.getPrivateState(s, 'eve')).toBeNull();
    // 2 players: 3♠ may be undealt, then the lowest dealt card opens
    expect(s.hands[s.turn!]).toContain(s.mustInclude);
    expect(s.mustInclude).toBe(Math.min(...Object.values(s.hands).flat()));
  });

  it('tới trắng ends the game at deal when enabled', () => {
    for (let seed = 1; seed < 5000; seed++) {
      const s = tienlen.createInitialState({ playerIds: [A, B, C, D], settings: tienlen.parseSettings({}) }, { now: 0, rng: seededRng(seed) });
      if (!s.instantWin) continue;
      expect(tienlen.checkOutcome(s)).toMatchObject({ winnerIds: [s.instantWin.by], reason: 'instant_win' });
      expect(tienlen.getPublicState(s).ranking[0]).toBe(s.instantWin.by);
      expect(tienlen.nextDeadline!(s)).toBeNull();
      return;
    }
    throw new Error('no instant win found in seeds');
  });
});
