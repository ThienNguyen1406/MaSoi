import { describe, expect, it } from 'vitest';
import { seededRng } from '../../rng';
import { GAMENEST_GAMES } from './index';
import { defaultOutcome, seatScoresFromGn } from './adapter';
import { gn_connect4 } from './games/connect4';
import { gn_hearts } from './games/hearts';

const ctx = (now = 1_000, seed = 1) => ({ now, rng: seededRng(seed) });

describe('GameNest adapter', () => {
  it('plays Connect 4 to a win through the engine contract', () => {
    let s = gn_connect4.createInitialState({ playerIds: ['a', 'b'], settings: {} }, ctx());
    const before = JSON.stringify(s);
    expect(gn_connect4.validateAction(s, 'b', { col: 0 }, ctx())).toMatchObject({ ok: false, code: 'g_not_your_turn', message: 'Chưa đến lượt bạn' });
    expect(gn_connect4.validateAction(s, 'x', { col: 0 }, ctx())).toMatchObject({ ok: false, code: 'NOT_A_PLAYER' });
    expect(gn_connect4.validateAction(s, 'a', 'col0', ctx())).toMatchObject({ ok: false, code: 'BAD_ACTION' });
    expect(JSON.stringify(s)).toBe(before); // rejected actions never mutate
    for (const [p, col] of [['a', 0], ['b', 1], ['a', 0], ['b', 1], ['a', 0], ['b', 1]] as const) {
      expect(gn_connect4.validateAction(s, p, { col }, ctx())).toEqual({ ok: true });
      s = gn_connect4.applyAction(s, p, { col }, ctx());
      expect(gn_connect4.checkOutcome(s)).toBeNull();
    }
    s = gn_connect4.applyAction(s, 'a', { col: 0 }, ctx());
    expect(gn_connect4.checkOutcome(s)).toMatchObject({ status: 'WIN', winnerIds: ['a'] });
  });

  it('keeps other hands out of the public view and of other seats', () => {
    const players = ['a', 'b', 'c', 'd'];
    const s = gn_hearts.createInitialState({ playerIds: players, settings: {} }, ctx(1_000, 7));
    const handsOf = (seat: number): unknown[] => (s.gn.hands as unknown[][])[seat]!;
    const pub = JSON.stringify(gn_hearts.getPublicState(s));
    const privA = JSON.stringify(gn_hearts.getPrivateState(s, 'a'));
    for (const seat of [1, 2, 3]) {
      for (const card of handsOf(seat)) {
        const token = JSON.stringify(card);
        expect(pub.includes(token) && !JSON.stringify(handsOf(0)).includes(token)).toBe(false);
        expect(privA.includes(token) && !JSON.stringify(handsOf(0)).includes(token)).toBe(false);
      }
    }
    expect(gn_hearts.getPrivateState(s, 'zz')).toBeNull();
  });

  it('maps seat chip/point arrays into outcome.scores', () => {
    const players = ['a', 'b', 'c'];
    expect(seatScoresFromGn({ chips: [900, 1100, 0] }, players)).toEqual({ a: 900, b: 1100, c: 0 });
    expect(defaultOutcome({ winner: 1, chips: [400, 1600, 0] }, players)).toMatchObject({
      status: 'WIN',
      winnerIds: ['b'],
      scores: { a: 400, b: 1600, c: 0 },
    });
  });

  it('uses ctx randomness: same seed, same deal', () => {
    const a = gn_hearts.createInitialState({ playerIds: ['a', 'b', 'c', 'd'], settings: {} }, ctx(1, 42));
    const b = gn_hearts.createInitialState({ playerIds: ['a', 'b', 'c', 'd'], settings: {} }, ctx(1, 42));
    expect(a.gn.hands).toEqual(b.gn.hands);
  });

  it('every vendored game starts at its minimum player count and has JSON-safe views', () => {
    const broken: string[] = [];
    for (const [code, engine] of Object.entries(GAMENEST_GAMES)) {
      for (const n of [engine.meta.minPlayers, engine.meta.maxPlayers]) {
        try {
          const ids = Array.from({ length: n }, (_, i) => `p${i}`);
          const s = engine.createInitialState({ playerIds: ids, settings: {} }, ctx(1_000, 3));
          JSON.parse(JSON.stringify(s));
          if (engine.getPrivateState(s, 'p0') === null) throw new Error('no private view');
          if (engine.checkOutcome(s) !== null) throw new Error('finished at start');
        } catch (e) {
          broken.push(`${code}@${n}: ${(e as Error).message}`);
        }
      }
    }
    expect(broken).toEqual([]);
  });
});
