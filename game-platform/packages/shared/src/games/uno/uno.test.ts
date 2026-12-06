import { describe, expect, it } from 'vitest';
import { seededRng } from '../../rng';
import { buildDeck, cardPoints, isPlayable, uno, type UnoState } from './index';

const ctx = (now = 1000, seed = 1) => ({ now, rng: seededRng(seed) });
const P = ['a', 'b', 'c'];

/** A hand-built state: a to play, top r-5-0, plenty of draw cards. */
function make(over: Partial<UnoState> = {}, players = P): UnoState {
  const hands: Record<string, string[]> = {};
  for (const p of players) hands[p] = ['g-1-0', 'g-2-0', 'g-3-0'];
  return {
    players: [...players], hands, drawPile: ['y-1-0', 'y-2-0', 'y-3-0', 'y-4-0', 'y-6-0', 'y-7-0'],
    discard: ['r-5-0'], color: 'r', turn: 0, dir: 1, hasDrawn: false, drawnCardId: null, unoVulnerable: [],
    turnSeconds: 0, deadline: null, lastEvent: { kind: 'start' }, outcome: null, ...over,
  };
}
const act = (s: UnoState, pid: string, a: unknown, c = ctx()) => {
  const v = uno.validateAction(s, pid, a, c);
  if (!v.ok) throw new Error(v.code);
  return uno.applyAction(s, pid, a, c);
};
const code = (s: UnoState, pid: string, a: unknown) => {
  const v = uno.validateAction(s, pid, a, ctx());
  return v.ok ? 'OK' : v.code;
};
const withHand = (pid: string, hand: string[], over: Partial<UnoState> = {}) => {
  const s = make(over);
  s.hands[pid] = hand;
  return s;
};

describe('uno', () => {
  it('deck has 108 unique cards with standard composition', () => {
    const d = buildDeck();
    expect(d).toHaveLength(108);
    expect(new Set(d).size).toBe(108);
    expect(d.filter((c) => c.startsWith('w-wild'))).toHaveLength(4);
    expect(d.filter((c) => c.startsWith('w-wd4'))).toHaveLength(4);
    expect(d.filter((c) => c.startsWith('r-'))).toHaveLength(25);
    expect(d.filter((c) => /^.-0-/.test(c))).toHaveLength(4);
    expect(cardPoints('r-7-0') + cardPoints('b-d2-1') + cardPoints('w-wd4-0')).toBe(77);
  });

  it('deals 7 each, conserves all 108 cards, first card is not WD4', () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = uno.createInitialState({ playerIds: ['a', 'b', 'c', 'd'], settings: {} }, ctx(0, seed));
      const all = [...s.drawPile, ...s.discard, ...Object.values(s.hands).flat()];
      expect(new Set(all).size).toBe(108);
      expect(all).toHaveLength(108);
      expect(s.discard[0]).not.toMatch(/wd4/);
      const v = s.discard[0]!.split('-')[1];
      if (v !== 'd2') for (const p of s.players) expect(s.hands[p]).toHaveLength(7);
    }
  });

  it('first card effects: skip and draw two skip seat 0; wild leaves colour open', () => {
    const start = (first: string, n = 3) => {
      // seed search for a deal whose first card has the wanted value
      for (let seed = 1; seed < 2000; seed++) {
        const s = uno.createInitialState({ playerIds: P.slice(0, n), settings: {} }, ctx(0, seed));
        if (s.discard[0]!.split('-')[1] === first) return s;
      }
      throw new Error('no seed');
    };
    expect(start('skip').turn).toBe(1);
    const d2 = start('d2');
    expect(d2.turn).toBe(1);
    expect(d2.hands.a).toHaveLength(9);
    const w = start('wild');
    expect(w.turn).toBe(0);
    expect(w.color).toBeNull();
    expect(uno.getPrivateState(w, 'a')!.playable).toHaveLength(7);
    expect(start('5').turn).toBe(0);
  });

  it('playable matching', () => {
    expect(isPlayable('r-1-0', 'r-5-0', 'r')).toBe(true);
    expect(isPlayable('g-5-0', 'r-5-0', 'r')).toBe(true);
    expect(isPlayable('g-skip-0', 'r-skip-1', 'r')).toBe(true);
    expect(isPlayable('g-6-0', 'r-5-0', 'r')).toBe(false);
    expect(isPlayable('w-wild-0', 'r-5-0', 'r')).toBe(true);
    expect(isPlayable('g-6-0', 'w-wild-0', 'g')).toBe(true);
    expect(isPlayable('b-6-0', 'w-wild-0', 'g')).toBe(false);
    expect(isPlayable('b-6-0', 'w-wild-0', null)).toBe(true);
  });

  it('rejects out-of-turn, card not in hand, unplayable, wild without colour, bad shape', () => {
    const s = withHand('a', ['g-1-0', 'w-wild-0', 'r-9-0']);
    expect(code(s, 'b', { type: 'draw' })).toBe('NOT_YOUR_TURN');
    expect(code(s, 'a', { type: 'play', cardId: 'b-1-0' })).toBe('CARD_NOT_IN_HAND');
    expect(code(s, 'a', { type: 'play', cardId: 'g-1-0' })).toBe('CARD_NOT_PLAYABLE');
    expect(code(s, 'a', { type: 'play', cardId: 'w-wild-0' })).toBe('COLOR_REQUIRED');
    expect(code(s, 'a', { type: 'play', cardId: 'w-wild-0', color: 'x' })).toBe('BAD_ACTION');
    expect(code(s, 'a', { type: 'fly' })).toBe('BAD_ACTION');
    expect(code(s, 'a', { type: 'pass' })).toBe('CANNOT_PASS');
    expect(code(s, 'z', { type: 'draw' })).toBe('NOT_IN_GAME');
    expect(code(s, 'a', { type: 'play', cardId: 'r-9-0' })).toBe('OK');
  });

  it('number card moves turn, sets colour', () => {
    const s = act(withHand('a', ['g-5-0', 'g-1-0']), 'a', { type: 'play', cardId: 'g-5-0', uno: true });
    expect(s.turn).toBe(1);
    expect(s.color).toBe('g');
  });

  it('skip, reverse, draw two, wild, wild draw four', () => {
    expect(act(withHand('a', ['r-skip-0', 'g-1-0', 'g-2-0']), 'a', { type: 'play', cardId: 'r-skip-0' }).turn).toBe(2);
    const rev = act(withHand('a', ['r-rev-0', 'g-1-0', 'g-2-0']), 'a', { type: 'play', cardId: 'r-rev-0' });
    expect(rev.dir).toBe(-1);
    expect(rev.turn).toBe(2);
    const d2 = act(withHand('a', ['r-d2-0', 'g-1-0', 'g-2-0']), 'a', { type: 'play', cardId: 'r-d2-0' });
    expect(d2.hands.b).toHaveLength(5);
    expect(d2.turn).toBe(2);
    const w = act(withHand('a', ['w-wild-0', 'g-1-0', 'g-2-0']), 'a', { type: 'play', cardId: 'w-wild-0', color: 'b' });
    expect(w.color).toBe('b');
    expect(w.turn).toBe(1);
    const w4 = act(withHand('a', ['w-wd4-0', 'g-1-0', 'g-2-0']), 'a', { type: 'play', cardId: 'w-wd4-0', color: 'y' });
    expect(w4.hands.b).toHaveLength(7);
    expect(w4.turn).toBe(2);
    expect(w4.color).toBe('y');
  });

  it('reverse with 2 players acts as skip', () => {
    const s = make({}, ['a', 'b']);
    s.hands.a = ['r-rev-0', 'g-1-0', 'g-2-0'];
    const n = act(s, 'a', { type: 'play', cardId: 'r-rev-0' });
    expect(n.turn).toBe(0);
  });

  it('draw: unplayable card passes automatically; playable card -> play it or pass', () => {
    const s1 = act(make({ drawPile: ['y-9-0'] }), 'a', { type: 'draw' });
    expect(s1.turn).toBe(1);
    expect(s1.hands.a).toContain('y-9-0');

    const s2 = act(withHand('a', ['r-1-0', 'g-1-0'], { drawPile: ['y-9-0', 'r-8-0'] }), 'a', { type: 'draw' });
    expect(s2.turn).toBe(0);
    expect(s2.hasDrawn).toBe(true);
    expect(uno.getPublicState(s2).mayPlayDrawn).toBe(true);
    expect(uno.getPrivateState(s2, 'a')).toMatchObject({ drawnCardId: 'r-8-0', playable: ['r-8-0'] });
    expect(code(s2, 'a', { type: 'draw' })).toBe('MUST_PLAY_OR_PASS');
    expect(code(s2, 'a', { type: 'play', cardId: 'r-1-0' })).toBe('MUST_PLAY_OR_PASS');
    expect(act(s2, 'a', { type: 'pass' }).turn).toBe(1);
    const played = act(s2, 'a', { type: 'play', cardId: 'r-8-0' });
    expect(played.turn).toBe(1);
    expect(played.discard.at(-1)).toBe('r-8-0');
  });

  it('reshuffles discard (except top) when draw pile is empty; skips draw if nothing left', () => {
    const s = act(make({ drawPile: [], discard: ['y-1-0', 'y-2-0', 'r-5-0'] }), 'a', { type: 'draw' });
    expect(s.discard).toEqual(['r-5-0']);
    expect(s.drawPile.length + s.hands.a!.length).toBe(5);
    const e = act(make({ drawPile: [], discard: ['r-5-0'] }), 'a', { type: 'draw' });
    expect(e.hands.a).toHaveLength(3);
    expect(e.turn).toBe(1);
  });

  it('UNO catch penalty, protection, and window closing', () => {
    const s = withHand('a', ['r-1-0', 'g-2-0']);
    const caught = act(s, 'a', { type: 'play', cardId: 'r-1-0' });
    expect(uno.getPublicState(caught).unoVulnerable).toEqual(['a']);
    expect(code(caught, 'a', { type: 'catch', targetId: 'a' })).toBe('CANNOT_CATCH');
    const after = act(caught, 'c', { type: 'catch', targetId: 'a' });
    expect(after.hands.a).toHaveLength(3);
    expect(after.unoVulnerable).toEqual([]);
    expect(code(after, 'c', { type: 'catch', targetId: 'a' })).toBe('CANNOT_CATCH');

    const safe = act(s, 'a', { type: 'play', cardId: 'r-1-0', uno: true });
    expect(code(safe, 'b', { type: 'catch', targetId: 'a' })).toBe('CANNOT_CATCH');

    const next = act(caught, 'b', { type: 'draw' }); // next player acted
    expect(code(next, 'c', { type: 'catch', targetId: 'a' })).toBe('CANNOT_CATCH');
  });

  it('win on empty hand with scores', () => {
    const s = withHand('a', ['r-1-0']);
    s.hands.b = ['b-7-0', 'b-skip-0'];
    s.hands.c = ['w-wd4-1'];
    const end = act(s, 'a', { type: 'play', cardId: 'r-1-0' });
    expect(uno.checkOutcome(end)).toEqual({ status: 'WIN', winnerIds: ['a'], scores: { a: 77, b: 0, c: 0 }, reason: 'Hết bài' });
    expect(code(end, 'b', { type: 'draw' })).toBe('GAME_OVER');
    expect(uno.nextDeadline!(end)).toBeNull();
    expect(uno.getPublicState(end).turn).toBeNull();
  });

  it('public state never contains hands or deck order', () => {
    const s = uno.createInitialState({ playerIds: P, settings: {} }, ctx(0, 7));
    const json = JSON.stringify(uno.getPublicState(s));
    for (const c of [...Object.values(s.hands).flat(), ...s.drawPile]) expect(json).not.toContain(`"${c}"`);
    expect(uno.getPrivateState(s, 'zz')).toBeNull();
    const priv = JSON.stringify(uno.getPrivateState(s, 'a'));
    for (const c of s.hands.b!) expect(priv).not.toContain(c);
  });

  it('applyAction does not mutate its input', () => {
    const s = withHand('a', ['r-d2-0', 'g-1-0', 'g-2-0']);
    const snap = JSON.stringify(s);
    act(s, 'a', { type: 'play', cardId: 'r-d2-0' });
    act(s, 'a', { type: 'draw' });
    uno.onTimeout!({ ...s, deadline: 0 }, ctx());
    uno.onPlayerLeave!(s, 'b', ctx());
    expect(JSON.stringify(s)).toBe(snap);
  });

  it('settings and turn clock: timeout auto-draws and passes', () => {
    expect(uno.parseSettings(undefined)).toEqual({ turnSeconds: 0 });
    expect(uno.parseSettings({ turnSeconds: 30 })).toEqual({ turnSeconds: 30 });
    expect(() => uno.parseSettings({ turnSeconds: 10 })).toThrow();
    expect(() => uno.parseSettings({ turnSeconds: 91 })).toThrow();

    const s = uno.createInitialState({ playerIds: ['a', 'b'], settings: { turnSeconds: 20 } }, ctx(5000, 3));
    expect(uno.nextDeadline!(s)).toBe(25_000);
    const pid = s.players[s.turn]!;
    const before = s.hands[pid]!.length;
    const t = uno.onTimeout!(s, ctx(25_000));
    expect(t.hands[pid]).toHaveLength(before + 1);
    expect(t.players[t.turn]).not.toBe(pid);
    expect(t.deadline).toBe(45_000);
    expect(uno.onTimeout!(s, ctx(24_999))).toBe(s); // early alarm: no-op
  });

  it('leave: cards go to bottom of pile, turn moves on, last player wins', () => {
    const s = make();
    const l = uno.onPlayerLeave!(s, 'a', ctx());
    expect(l.players).toEqual(['b', 'c']);
    expect(l.players[l.turn]).toBe('b');
    expect(l.drawPile.slice(0, 3)).toEqual(['g-1-0', 'g-2-0', 'g-3-0']);
    const back = uno.onPlayerLeave!(make({ dir: -1 }), 'a', ctx());
    expect(back.players[back.turn]).toBe('c');
    const other = uno.onPlayerLeave!(make({ turn: 2 }), 'a', ctx());
    expect(other.players[other.turn]).toBe('c');
    const last = uno.onPlayerLeave!(l, 'b', ctx());
    expect(uno.checkOutcome(last)?.winnerIds).toEqual(['c']);
  });
});
