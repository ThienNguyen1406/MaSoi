import { describe, expect, it } from 'vitest';
import { seededRng } from '../../rng';
import { domino, TILES, type DominoState } from './index';

const ctx = (now = 0) => ({ now, rng: seededRng(3) });
const t = (a: number, b: number) => TILES.findIndex(([x, y]) => x === a && y === b);
const start = (n = 2) => domino.createInitialState({ playerIds: ['a', 'b', 'c', 'd'].slice(0, n), settings: {} }, ctx());

describe('domino', () => {
  it('deals 7 each and the opener must be played', () => {
    const s = start(2);
    expect(TILES).toHaveLength(28);
    expect(s.boneyard).toHaveLength(14);
    const other = s.hands[s.turn!]!.find((x) => x !== s.opener)!;
    expect(domino.validateAction(s, s.turn!, { type: 'play', tile: other, end: 'left' }, ctx())).toMatchObject({ code: 'MUST_OPEN' });
  });

  it('turns tiles to match and rejects bad moves', () => {
    const s: DominoState = { ...start(), opener: null, turn: 'a', line: [{ tile: t(2, 5), a: 2, b: 5 }], hands: { a: [t(1, 2), t(0, 0)], b: [t(3, 3)] } };
    expect(domino.validateAction(s, 'a', { type: 'play', tile: t(1, 2), end: 'right' }, ctx())).toMatchObject({ code: 'NO_MATCH' });
    expect(domino.validateAction(s, 'a', { type: 'draw' }, ctx())).toMatchObject({ code: 'HAS_MOVE' });
    const next = domino.applyAction(s, 'a', { type: 'play', tile: t(1, 2), end: 'left' }, ctx());
    expect(next.line[0]).toMatchObject({ a: 1, b: 2 });
    expect(next.turn).toBe('b');
    expect(domino.getPublicState(next).players[0]!.hand).toBeNull();
  });

  it('a blocked game goes to the fewest pips', () => {
    let s: DominoState = { ...start(), opener: null, turn: 'a', boneyard: [], line: [{ tile: t(6, 6), a: 6, b: 6 }], hands: { a: [t(0, 1)], b: [t(4, 5)] } };
    s = domino.applyAction(s, 'a', { type: 'pass' }, ctx());
    s = domino.applyAction(s, 'b', { type: 'pass' }, ctx());
    expect(s.outcome).toMatchObject({ status: 'WIN', winnerIds: ['a'], reason: 'blocked' });
  });

  it('finishes on timeouts with a leaver', () => {
    let s = domino.onPlayerLeave!(start(4), 'b', ctx());
    for (let i = 0; i < 200 && !s.outcome; i++) s = domino.onTimeout!(s, ctx(s.deadline!));
    expect(s.outcome).not.toBeNull();
  });
});
