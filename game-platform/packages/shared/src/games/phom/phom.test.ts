import { describe, expect, it } from 'vitest';
import { seededRng } from '../../rng';
import { autoDiscard, bestArrangement, buildDeck, isPhom, phom, type PhomState } from './index';

const [A, B, C, D] = ['a', 'b', 'c', 'd'];
const ctx = (now = 1000) => ({ now, rng: seededRng(7) });
const start = (n = 4, seed = 7, settings: Record<string, unknown> = {}) =>
  phom.createInitialState({ playerIds: [A, B, C, D].slice(0, n), settings: phom.parseSettings(settings) }, { now: 1000, rng: seededRng(seed) });

/** Fixed hands (seat order), deck (top = last), and any state patch. */
function rig(hands: string[][], deck: string[] = [], patch: Partial<PhomState> = {}): PhomState {
  const s = start(hands.length);
  return { ...s, hands: Object.fromEntries(s.players.map((p, i) => [p, [...hands[i]!]])), deck: [...deck], outcome: null, ranking: null, turn: A, phase: 'discard', ...patch };
}
const code = (s: PhomState, p: string, a: unknown) => {
  const r = phom.validateAction(s, p, a, ctx());
  return r.ok ? 'OK' : r.code;
};
const act = (s: PhomState, p: string, a: unknown) => {
  expect(code(s, p, a)).toBe('OK');
  return phom.applyAction(s, p, a, ctx());
};

// no phỏm in either hand
const HA = ['1c', '3d', '5h', '7s', '9c', '11d', '13s', '2h', '4c', '6d'];
const HB = ['7h', '7d', '10s', '12c', '2c', '4d', '6h', '9s', '11h'];

describe('phom rules helpers', () => {
  it('detects phỏm', () => {
    expect(isPhom(['5s', '5h', '5d'])).toBe(true);
    expect(isPhom(['5s', '5h', '5d', '5c'])).toBe(true);
    expect(isPhom(['1s', '2s', '3s'])).toBe(true);
    expect(isPhom(['6s', '4s', '5s', '7s'])).toBe(true);
    expect(isPhom(['12s', '13s', '1s'])).toBe(false); // A is low only
    expect(isPhom(['4s', '5s', '6h'])).toBe(false);
    expect(isPhom(['5s', '5h'])).toBe(false);
    expect(isPhom(['5s', '5s', '5h'])).toBe(false);
    expect(isPhom(['4s', '6s', '7s'])).toBe(false);
  });

  it('finds the min-points arrangement, honoring locked cards', () => {
    const hand = ['5s', '6s', '7s', '7h', '7d', '1c'];
    expect(bestArrangement(hand)).toEqual({ groups: [['7s', '7d', '7h']], left: ['1c', '5s', '6s'], points: 12 });
    expect(bestArrangement(hand, ['5s'])?.points).toBe(15);
    expect(bestArrangement(hand, ['5s', '7h'])).toBeNull(); // both phỏm need 7s
    expect(bestArrangement(['1s', '2s', '3s', '3h', '3d'], ['1s', '3h'])).toBeNull(); // 3s cannot be in both
    expect(bestArrangement(['1c', '2c', '3c', '4c', '4h', '4d'])?.points).toBe(0);
    expect(bestArrangement(['2s', '9h'])).toEqual({ groups: [], left: ['2s', '9h'], points: 11 });
    expect(autoDiscard(hand, [])).toBe('6s');
  });

  it('parses settings', () => {
    expect(phom.parseSettings(undefined)).toEqual({ turnSeconds: 30 });
    expect(phom.parseSettings({ turnSeconds: 0 })).toEqual({ turnSeconds: 0 });
    for (const bad of [{ turnSeconds: 5 }, { turnSeconds: 121 }, { turnSeconds: 'x' }]) expect(() => phom.parseSettings(bad)).toThrow();
  });
});

describe('phom game', () => {
  it('deals deterministically: dealer 10, others 9, 52 unique cards', () => {
    const s = start(4, 42);
    expect(start(4, 42)).toEqual(s);
    expect(start(4, 43).hands).not.toEqual(s.hands);
    expect(Object.values(s.hands).map((h) => h.length)).toEqual([10, 9, 9, 9]);
    expect(s.deck).toHaveLength(15);
    expect(new Set([...Object.values(s.hands).flat(), ...s.deck])).toEqual(new Set(buildDeck()));
    expect(s.turn).toBe(A);
    expect(s.phase).toBe('discard');
    expect(phom.nextDeadline!(s)).toBe(31000);
    expect(() => phom.createInitialState({ playerIds: [A], settings: {} }, ctx())).toThrow();
  });

  it('turn flow: dealer discards first, then take then discard', () => {
    let s = rig([HA, HB], ['13h', '12h']);
    const snap = JSON.stringify(s);
    expect(code(s, A, { type: 'draw' })).toBe('ALREADY_TOOK');
    expect(code(s, B, { type: 'draw' })).toBe('NOT_YOUR_TURN');
    expect(code(s, A, { type: 'discard', card: '8h' })).toBe('CARD_NOT_IN_HAND');
    expect(code(s, 'eve', { type: 'draw' })).toBe('NOT_IN_GAME');
    for (const bad of [null, {}, { type: 'discard', card: '14s' }, { type: 'discard', card: '0s' }, { type: 'nuke' }]) expect(code(s, A, bad)).toBe('BAD_ACTION');
    expect(JSON.stringify(s)).toBe(snap);
    s = act(s, A, { type: 'discard', card: '13s' });
    expect([s.turn, s.phase, s.lastDiscard]).toEqual([B, 'take', { by: A, card: '13s', final: false }]);
    expect(code(s, B, { type: 'discard', card: '7h' })).toBe('MUST_TAKE');
    expect(code(s, B, { type: 'eat' })).toBe('CANNOT_EAT');
    s = act(s, B, { type: 'draw' });
    expect(s.hands[B]).toContain('12h');
    expect([s.phase, s.lastDiscard, s.deck.length]).toEqual(['discard', null, 1]);
    s = act(s, B, { type: 'discard', card: '12h' });
    expect([s.turn, s.phase, s.discardCount]).toEqual([A, 'take', { a: 1, b: 1 }]);
    expect(s.discards).toEqual({ a: ['13s'], b: ['12h'] });
  });

  it('eats only into a phỏm; eaten card is locked and its phỏm protected', () => {
    let s = rig([HA, HB], ['13h']);
    s = act(s, A, { type: 'discard', card: '7s' });
    expect(phom.getPrivateState(s, B)?.canEat).toBe(true);
    s = act(s, B, { type: 'eat' });
    expect(s.hands[B]).toContain('7s');
    expect(s.discards[A]).toEqual([]);
    expect(s.event).toMatchObject({ kind: 'eat', by: B, card: '7s', chot: false });
    expect(phom.getPrivateState(s, B)?.locked).toEqual(['7s']);
    expect(code(s, B, { type: 'eat' })).toBe('ALREADY_TOOK');
    expect(code(s, B, { type: 'discard', card: '7s' })).toBe('CARD_LOCKED');
    expect(code(s, B, { type: 'discard', card: '7h' })).toBe('BREAKS_PHOM');
    s = act(s, B, { type: 'discard', card: '12c' });
    expect(code(s, A, { type: 'eat' })).toBe('CANNOT_EAT');
  });

  it('nothing to eat after a leave reset', () => {
    const s = rig([HA, HB], [], { turn: B, phase: 'take', lastDiscard: null });
    expect(code(s, B, { type: 'eat' })).toBe('NOTHING_TO_EAT');
  });

  it('hạ, gửi, last discard and scoring', () => {
    const ha = ['3h', '4h', '5h', '9s', '9c', '9d', '1c', '2d', '6s', '13c'];
    const hb = ['6h', '10s', '10c', '10d', '11h', '12d', '7c', '8s', '1s'];
    let s = rig([ha, hb], ['1d'], { phase: 'lay', discardCount: { a: 3, b: 3 } });
    expect(code(s, A, { type: 'discard', card: '13c' })).toBe('MUST_LAY');
    expect(code(s, A, { type: 'lay', groups: [['3h', '4h', '9s']] })).toBe('NOT_A_PHOM');
    expect(code(s, A, { type: 'lay', groups: [['3h', '4h', '5h'], ['5h', '9c', '9d']] })).toBe('BAD_GROUPS');
    expect(code(s, A, { type: 'send', card: '1c', targetId: B, group: 0 })).toBe('NOT_SEND_PHASE');
    s = act(s, A, { type: 'lay', groups: [['5h', '4h', '3h'], ['9s', '9c', '9d']] });
    expect(s.laid[A]).toEqual([['3h', '4h', '5h'], ['9s', '9c', '9d']]);
    expect(code(s, A, { type: 'send', card: '1c', targetId: B, group: 0 })).toBe('BAD_TARGET');
    s = act(s, A, { type: 'discard', card: '13c' });
    expect(s.done).toEqual([A]);
    expect(s.lastDiscard).toEqual({ by: A, card: '13c', final: true });
    s = act(s, B, { type: 'draw' });
    expect(s.phase).toBe('lay');
    s = act(s, B, { type: 'lay', groups: [['10s', '10c', '10d']] });
    expect(phom.getPrivateState(s, B)?.sendOptions).toEqual([{ card: '6h', targetId: A, group: 0 }]);
    expect(code(s, B, { type: 'send', card: '7c', targetId: A, group: 0 })).toBe('CANNOT_SEND');
    expect(code(s, B, { type: 'send', card: '6h', targetId: B, group: 0 })).toBe('BAD_TARGET');
    s = act(s, B, { type: 'send', card: '6h', targetId: A, group: 0 });
    expect(s.laid[A]![0]).toEqual(['3h', '4h', '5h', '6h']);
    s = act(s, B, { type: 'discard', card: '12d' });
    const out = phom.checkOutcome(s);
    expect(out).toEqual({ status: 'WIN', winnerIds: [A], scores: { a: 9, b: 28 }, reason: 'points' });
    expect(s.ranking!.map((r) => [r.id, r.rank, r.points, r.mom])).toEqual([[A, 1, 9, false], [B, 2, 28, false]]);
    expect(phom.nextDeadline!(s)).toBeNull();
    expect(code(s, B, { type: 'draw' })).toBe('GAME_OVER');
  });

  it('eaten cards must be laid, one per phỏm', () => {
    const ha = ['3h', '4h', '5h', '5s', '5c', '1c', '2d', '6s', '13c', '11d'];
    const s = rig([ha, HB], [], { phase: 'lay', discardCount: { a: 3, b: 3 }, eaten: { a: ['5h', '5s'], b: [] } });
    expect(code(s, A, { type: 'lay', groups: [['3h', '4h', '5h']] })).toBe('EATEN_NOT_LAID');
    expect(code(s, A, { type: 'lay', groups: [['5h', '5s', '5c']] })).toBe('TWO_EATEN');
  });

  it('móm ranks below a non-móm player with more points and cannot send', () => {
    const ha = ['6h', '7h', '8h', '9s', '9d', '9c', '13c', '12s', '11c', '13d'];
    const hb = ['1s', '1c', '2d', '2h', '3s', '3c', '4d', '4h', '5s'];
    let s = rig([ha, hb], ['10c'], { phase: 'lay', discardCount: { a: 3, b: 3 } });
    s = act(s, A, { type: 'lay', groups: [['6h', '7h', '8h'], ['9s', '9d', '9c']] });
    s = act(s, A, { type: 'discard', card: '13d' });
    s = act(s, B, { type: 'draw' });
    s = act(s, B, { type: 'lay', groups: [] });
    expect(code(s, B, { type: 'send', card: '5s', targetId: A, group: 0 })).toBe('MOM_CANNOT_SEND');
    s = act(s, B, { type: 'discard', card: '10c' });
    expect(s.ranking!.map((r) => [r.id, r.points, r.mom])).toEqual([[A, 36, false], [B, 25, true]]);
    expect(s.outcome!.winnerIds).toEqual([A]);
  });

  it('ăn chốt: eating a last-round discard is counted', () => {
    let s = rig([HA, HB], ['13h'], { phase: 'send', discardCount: { a: 3, b: 3 }, laid: { a: [], b: null } });
    s = act(s, A, { type: 'discard', card: '7s' });
    s = act(s, B, { type: 'eat' });
    expect(s.chot[B]).toBe(1);
    expect(s.event.chot).toBe(true);
    expect(s.phase).toBe('lay');
  });

  it('ù: taking a card that completes phỏm for 9 of 10 cards wins instantly', () => {
    const ha = ['1c', '3d', '5s', '7s', '9h', '11d', '13s', '2h', '4c', '12d'];
    const hb = ['3h', '4h', '5h', '9s', '9c', '9d', '12s', '12c', '7d'];
    let s = rig([ha, hb]);
    s = act(s, A, { type: 'discard', card: '12d' });
    s = act(s, B, { type: 'eat' });
    expect(s.outcome).toMatchObject({ status: 'WIN', winnerIds: [B], reason: 'u' });
    expect(s.ranking![0]).toMatchObject({ id: B, u: true, points: 0, rank: 1 });
    expect(s.event).toEqual({ kind: 'u', by: B });
  });

  it('timeout: draw + discard highest loose card; lay phase auto-lays', () => {
    let s = start(4, 5);
    const dealerCard = autoDiscard(s.hands[A]!, []);
    expect(phom.onTimeout!(s, ctx(30999))).toBe(s); // not yet
    s = phom.onTimeout!(s, ctx(31000));
    expect(s.discards[A]).toEqual([dealerCard]);
    expect(s.event).toEqual({ kind: 'timeout', by: A, card: dealerCard });
    expect([s.turn, s.deadline]).toEqual([B, 61000]);
    s = phom.onTimeout!(s, ctx(61000));
    expect([s.hands[B]!.length, s.deck.length, s.turn]).toEqual([9, 14, C]);

    const ha = ['3h', '4h', '5h', '9s', '9c', '9d', '1c', '2d', '6s', '13c'];
    let t = rig([ha, HB], [], { phase: 'lay', discardCount: { a: 3, b: 3 } });
    t = phom.onTimeout!(t, ctx(31000));
    expect(t.laid[A]).toEqual([['9s', '9c', '9d'], ['3h', '4h', '5h']]);
    expect(t.discards[A]).toEqual(['13c']);
    expect(t.done).toEqual([A]);
  });

  it('a full game of timeouts ends with a complete ranking', () => {
    for (const [n, seed] of [[4, 1], [4, 2], [3, 3], [2, 4]] as const) {
      let s = start(n, seed);
      let now = 1000;
      for (let i = 0; i < 200 && !s.outcome; i++) s = phom.onTimeout!(s, ctx((now = s.deadline!)));
      expect(s.outcome).not.toBeNull();
      expect(s.ranking!.map((r) => r.rank)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
      if (s.outcome!.reason === 'points') {
        expect(s.done).toHaveLength(n);
        for (const r of s.ranking!) expect(r.points).toBe(s.hands[r.id]!.reduce((t, c) => t + Number(c.slice(0, -1)), 0));
      }
      expect(now).toBeGreaterThan(1000);
    }
  });

  it('leave: leaver is móm and last, play continues, last one standing wins', () => {
    let s = start(3, 9);
    s = phom.onTimeout!(s, ctx(31000)); // A discards, B to move
    s = phom.onPlayerLeave!(s, B, ctx(32000));
    expect([s.turn, s.phase, s.lastDiscard]).toEqual([C, 'take', null]);
    expect(phom.getPrivateState(s, B)).toBeNull();
    expect(code(s, B, { type: 'draw' })).toBe('NOT_IN_GAME');
    expect(phom.onPlayerLeave!(s, B, ctx())).toBe(s);
    s = phom.onPlayerLeave!(s, A, ctx(33000)); // not his turn
    expect(s.outcome).toMatchObject({ winnerIds: [C], reason: 'last_standing' });
    expect(s.ranking!.map((r) => [r.id, r.mom, r.left])).toEqual([[C, expect.any(Boolean), false], [A, true, true], [B, true, true]]);
  });

  it('public state hides hands and deck order; private shows only my hand', () => {
    const s = start(4, 11);
    const pub = JSON.stringify(phom.getPublicState(s));
    for (const c of [...Object.values(s.hands).flat(), ...s.deck]) expect(pub).not.toContain(`"${c}"`);
    expect(phom.getPublicState(s).players.map((p) => p.handCount)).toEqual([10, 9, 9, 9]);
    expect(phom.getPublicState(s).deckCount).toBe(15);
    const priv = phom.getPrivateState(s, B)!;
    expect(priv.hand).toEqual([...s.hands[B]!].sort((x, y) => Number(x.slice(0, -1)) - Number(y.slice(0, -1)) || 'scdh'.indexOf(x.slice(-1)) - 'scdh'.indexOf(y.slice(-1))));
    const privJson = JSON.stringify(priv);
    for (const c of s.hands[A]!) expect(privJson).not.toContain(`"${c}"`);
    expect(phom.getPrivateState(s, 'spectator')).toBeNull();
  });
});
