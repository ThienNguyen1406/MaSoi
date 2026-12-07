import { describe, expect, it } from 'vitest';
import { seededRng } from '../../rng';
import type { GameEngine } from '../../engine';
import type { GnState } from './adapter';
import { gn_texas } from './games/texas';
import { gn_mahjong_cantonese } from './games/mahjong-cantonese';
import { gn_monopoly } from './games/monopoly';
import { gn_exploding_kittens } from './games/exploding-kittens';

/**
 * Whole matches played by a simple bot (first legal action from a fixed list), on several seeds and table sizes:
 * a match must always end, nobody gets stuck without a legal move, and no engine call throws.
 */
type Pick = (gn: Record<string, any>, seat: number) => unknown[];

const BOTS: [GameEngine<GnState>, Pick][] = [
  [gn_texas, () => [{ action: 'all_in' }, { action: 'call' }, { action: 'check' }]],
  [gn_mahjong_cantonese, (gn, seat) => [
    { type: 'win' }, { type: 'pass' },
    { type: 'discard', tileId: gn.hands[seat]?.at(-1)?.id },
  ]],
  [gn_monopoly, () => [{ type: 'roll' }, { type: 'buy' }, { type: 'skip_buy' }, { type: 'end_turn' }, { type: 'pass' }]],
  [gn_exploding_kittens, () => [{ draw: true }, { position: 0 }]],
];

function play(e: GameEngine<GnState>, pick: Pick, n: number, seed: number, maxSteps: number) {
  const rng = seededRng(seed);
  let now = 1_000;
  const ctx = () => ({ now, rng });
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  let s = e.createInitialState({ playerIds: ids, settings: {} }, ctx());
  for (let step = 0; step < maxSteps; step++) {
    if (e.checkOutcome(s)) return { s, step };
    now += 1_000;
    const move = ids.flatMap((id, seat) => pick(s.gn, seat).map((a) => [id, a] as const))
      .find(([id, a]) => e.validateAction(s, id, a, ctx()).ok);
    if (move) { s = e.applyAction(s, move[0], move[1], ctx()); continue; }
    const d = e.nextDeadline?.(s);
    if (!d) throw new Error(`${e.meta.code}: stuck at step ${step}, phase ${s.gn.phase}`);
    now = Math.max(now, d);
    s = e.onTimeout!(s, ctx());
  }
  return { s, step: maxSteps };
}

describe('GameNest full matches', () => {
  for (const [e, pick] of BOTS) {
    it(`${e.meta.code}: ends at ${e.meta.minPlayers} and ${e.meta.maxPlayers} players`, { timeout: 30_000 }, () => {
      for (const n of [e.meta.minPlayers, e.meta.maxPlayers]) {
        for (let seed = 1; seed <= 3; seed++) {
          const { s, step } = play(e, pick, n, seed, 20_000);
          expect(e.checkOutcome(s), `${n} players, seed ${seed}, ${step} steps`).not.toBeNull();
        }
      }
    });
  }
});

describe('monopoly round limit', () => {
  it('accepts 30 / 50 / 80 (default 50), rejects anything else, and the match uses it', () => {
    expect(gn_monopoly.parseSettings({}, 4)).toEqual({ roundLimit: 50 });
    expect(gn_monopoly.parseSettings({ roundLimit: 30 }, 4)).toEqual({ roundLimit: 30 });
    expect(() => gn_monopoly.parseSettings({ roundLimit: 7 }, 4)).toThrow();
    expect(() => gn_monopoly.parseSettings({ roundLimit: 0 }, 4)).toThrow();
    const s = gn_monopoly.createInitialState({ playerIds: ['a', 'b'], settings: { roundLimit: 30 } }, { now: 1, rng: seededRng(1) });
    expect(s.gn.roundLimit).toBe(30);
  });
});

describe('monopoly auction', () => {
  // Seat 0 lands on an unowned lot and skips it: the lot goes to auction.
  function landed() {
    const ctx = { now: 1, rng: seededRng(1) };
    let s = gn_monopoly.createInitialState({ playerIds: ['a', 'b', 'c'], settings: {} }, ctx);
    s = { ...s, gn: { ...s.gn, phase: 'landed', pendingAction: 'can_buy', positions: [1, 0, 0] } };
    s = gn_monopoly.applyAction(s, 'a', { type: 'skip_buy' }, ctx);
    return { s, ctx };
  }
  it('highest bid wins once everyone else passes; low bids and other moves are refused', () => {
    let { s, ctx } = landed();
    expect(s.gn.phase).toBe('auction');
    expect(gn_monopoly.validateAction(s, 'a', { type: 'roll' }, ctx).ok).toBe(false);
    s = gn_monopoly.applyAction(s, 'b', { type: 'bid', amount: 20 }, ctx);
    expect(gn_monopoly.validateAction(s, 'c', { type: 'bid', amount: 25 }, ctx).ok).toBe(false);
    s = gn_monopoly.applyAction(s, 'c', { type: 'bid', amount: 30 }, ctx);
    s = gn_monopoly.applyAction(s, 'a', { type: 'auction_pass' }, ctx);
    s = gn_monopoly.applyAction(s, 'b', { type: 'auction_pass' }, ctx);
    expect(s.gn.auction).toBeNull();
    expect(s.gn.properties[1]).toEqual({ owner: 2, houses: 0 });
    expect(s.gn.cash[2]).toBe(s.gn.cash[1] - 30);
    expect(s.gn.phase).toBe('end_turn');
  });
  it('timeout with no bid leaves the lot with the bank', () => {
    let { s } = landed();
    const d = gn_monopoly.nextDeadline!(s)!;
    s = gn_monopoly.onTimeout!(s, { now: d, rng: seededRng(2) });
    expect(s.gn.properties[1]).toBeUndefined();
    expect(s.gn.lastAuction).toEqual({ pos: 1, winner: -1, price: 0 });
  });
});
