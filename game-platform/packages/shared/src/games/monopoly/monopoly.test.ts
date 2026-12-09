import { describe, expect, it } from 'vitest';
import { seededRng, type Rng } from '../../rng';
import { DECKS, monopoly, netWorth, TILES, type MonopolyAction, type MonopolyState } from './index';

const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
/** Dice / card indexes in call order (values are what rng.int returns: die face - 1). */
const fixed = (...v: number[]): Rng => ({ int: () => v.shift() ?? 0 });
const ctx = (rng: Rng = seededRng(1), now = 1000) => ({ now, rng });
const start = (n = 2, patch: Partial<MonopolyState> = {}): MonopolyState => ({
  ...monopoly.createInitialState({ playerIds: ids.slice(0, n), settings: { roundLimit: 30 } }, ctx()),
  ...patch,
});
const seat = (s: MonopolyState, i: number, patch: Partial<MonopolyState['seats'][number]>) =>
  ({ ...s, seats: s.seats.map((p, k) => (k === i ? { ...p, ...patch } : p)) });
function go(s: MonopolyState, id: string, a: MonopolyAction, rng?: Rng) {
  expect(monopoly.validateAction(s, id, a, ctx())).toEqual({ ok: true });
  return monopoly.applyAction(s, id, a, ctx(rng));
}
const ok = (s: MonopolyState, id: string, a: unknown) => monopoly.validateAction(s, id, a, ctx()).ok;
const roll = (s: MonopolyState, d1: number, d2: number, ...more: number[]) =>
  go(s, ids[s.current]!, { type: 'roll' }, fixed(d1 - 1, d2 - 1, ...more));

describe('monopoly settings and validation', () => {
  it('round limit 30 / 50 / 80', () => {
    expect(monopoly.parseSettings({})).toEqual({ roundLimit: 50 });
    expect(monopoly.parseSettings({ roundLimit: 80 })).toEqual({ roundLimit: 80 });
    for (const roundLimit of [0, 7, '30']) expect(() => monopoly.parseSettings({ roundLimit })).toThrow();
  });
  it('rejects junk, strangers and out-of-turn rolls without touching the state', () => {
    const s = start();
    const before = JSON.stringify(s);
    for (const a of [null, 'roll', { type: 'nope' }, { type: 'roll', dice: [6, 6] }, { type: 'build', tile: 99 }, { type: 'bid', amount: -5 }, { type: 'bid', amount: 1.5 }]) {
      expect(ok(s, 'a', a)).toBe(false);
    }
    expect(ok(s, 'zzz', { type: 'roll' })).toBe(false);
    expect(ok(s, 'b', { type: 'roll' })).toBe(false);
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('monopoly movement', () => {
  it('buy, then rent doubles with the full colour group', () => {
    let s = roll(start(), 1, 2); // tile 3
    expect(s.phase).toBe('buy');
    s = go(s, 'a', { type: 'buy' });
    expect(s.owned[3]).toBe(0);
    expect(s.seats[0]!.cash).toBe(1420);
    expect(s.current).toBe(1);
    s = roll({ ...s, owned: { 1: 0, 3: 0 } }, 1, 2);
    expect(s.seats[1]!.cash).toBe(1492);
    expect(s.seats[0]!.cash).toBe(1428);
  });
  it('doubles roll again; the third double goes to jail', () => {
    let s = roll(start(2, { owned: { 4: 0 } }), 5, 5); // jail corner, visiting
    expect([s.current, s.doubles, s.seats[0]!.tile]).toEqual([0, 1, 10]);
    s = roll({ ...s, doubles: 2 }, 1, 1);
    expect([s.current, s.seats[0]!.inJail, s.seats[0]!.tile]).toEqual([1, true, 10]);
  });
  it('jail: doubles walk out without a bonus turn; third miss pays 50 and moves', () => {
    const jailed = seat(start(), 0, { inJail: true, tile: 10 });
    const out = roll(jailed, 5, 5);
    expect([out.seats[0]!.inJail, out.seats[0]!.tile, out.current]).toEqual([false, 20, 1]);
    const miss = roll(jailed, 1, 2);
    expect([miss.seats[0]!.inJail, miss.seats[0]!.jailTurns, miss.current]).toEqual([true, 1, 1]);
    const third = roll(seat(jailed, 0, { jailTurns: 2 }), 4, 6);
    expect([third.seats[0]!.inJail, third.seats[0]!.tile, third.seats[0]!.cash]).toEqual([false, 20, 1450]);
    const paid = go(jailed, 'a', { type: 'jail_pay' });
    expect([paid.seats[0]!.inJail, paid.seats[0]!.cash, paid.current]).toEqual([false, 1450, 0]);
    expect(ok(jailed, 'a', { type: 'jail_card' })).toBe(false);
  });
  it('a card moving to Start pays the bonus exactly once', () => {
    let s = roll(seat(start(), 0, { tile: 4 }), 1, 2, 0); // chance at 7, card 0
    expect(s.phase).toBe('event');
    s = go(s, 'a', { type: 'card_ok' });
    expect([s.seats[0]!.tile, s.seats[0]!.cash]).toEqual([0, 1700]);
  });
  it('every card resolves', () => {
    for (const deck of ['chance', 'community'] as const) {
      DECKS[deck].forEach((_, index) => {
        const s = seat(start(3, { phase: 'event', card: { deck, index } }), 0, { tile: 7 });
        expect(go(s, 'a', { type: 'card_ok' }).card).toBeNull();
      });
    }
  });
});

describe('monopoly auction', () => {
  const landed = () => go(roll(start(3), 1, 2), 'a', { type: 'decline' });
  it('turn-based bidding, highest wins', () => {
    let s = landed();
    expect([s.phase, s.auction!.bidder]).toEqual(['auction', 0]);
    expect(ok(s, 'b', { type: 'bid', amount: 10 })).toBe(false);
    s = go(s, 'a', { type: 'bid', amount: 20 });
    expect(ok(s, 'b', { type: 'bid', amount: 20 })).toBe(false);
    s = go(s, 'b', { type: 'bid', amount: 30 });
    s = go(s, 'c', { type: 'pass' });
    s = go(s, 'a', { type: 'pass' });
    expect([s.auction, s.owned[3], s.seats[1]!.cash, s.current]).toEqual([null, 1, 1470, 1]);
  });
  it('timeouts pass each bidder; no bid leaves the lot unsold', () => {
    let s = landed();
    for (let k = 0; k < 3; k++) s = monopoly.onTimeout!(s, ctx(seededRng(1), monopoly.nextDeadline!(s)!));
    expect([s.phase, s.owned[3], s.current]).toEqual(['idle', undefined, 1]);
  });
  it('an idle turn that times out rolls for the player instead of skipping', () => {
    const s0 = monopoly.createInitialState({ playerIds: ['a', 'b'], settings: {} }, ctx());
    const s = monopoly.onTimeout!(s0, ctx(seededRng(7), s0.deadline));
    expect(s.rollId).toBe(s0.rollId + 1);
    expect(s.seats[0]!.tile !== 0 || s.seats[0]!.inJail).toBe(true);
  });
  it('the lander leaving mid-auction does not wedge the game', () => {
    let s = monopoly.onPlayerLeave!(landed(), 'a', ctx());
    expect([s.phase, s.auction!.bidder]).toEqual(['auction', 1]);
    s = go(go(s, 'b', { type: 'bid', amount: 5 }), 'c', { type: 'pass' });
    expect([s.owned[3], s.current]).toEqual([1, 1]);
  });
});

describe('monopoly build, mortgage, trade, debt', () => {
  it('builds and sells evenly', () => {
    let s = start(2, { owned: { 1: 0, 3: 0 } });
    s = go(s, 'a', { type: 'build', tile: 1 });
    expect(ok(s, 'a', { type: 'build', tile: 1 })).toBe(false);
    s = go(s, 'a', { type: 'build', tile: 3 });
    s = go(s, 'a', { type: 'build', tile: 3 });
    expect(ok(s, 'a', { type: 'sell', tile: 1 })).toBe(false);
    expect(ok(s, 'a', { type: 'mortgage', tile: 1 })).toBe(false);
    s = go(s, 'a', { type: 'sell', tile: 3 });
    expect(s.seats[0]!.cash).toBe(1500 - 150 + 25);
  });
  it('mortgage and redeem at 110%', () => {
    let s = go(start(2, { owned: { 39: 0 } }), 'a', { type: 'mortgage', tile: 39 });
    expect(s.seats[0]!.cash).toBe(1700);
    s = go(s, 'a', { type: 'unmortgage', tile: 39 });
    expect([s.seats[0]!.cash, s.mortgaged[39]]).toEqual([1480, undefined]);
  });
  it('trade: only the target accepts; offers expire', () => {
    const offer = { type: 'trade_offer' as const, to: 1, giveCash: 100, getCash: 0, giveTiles: [], getTiles: [3], giveCards: 0, getCards: 0 };
    let s = go(start(3, { owned: { 3: 1 } }), 'a', offer);
    expect(ok(s, 'c', { type: 'trade_accept' })).toBe(false);
    expect(ok(s, 'c', { ...offer, to: 0, getTiles: [] })).toBe(false);
    const done = go(s, 'b', { type: 'trade_accept' });
    expect([done.owned[3], done.seats[0]!.cash, done.seats[1]!.cash]).toEqual([0, 1400, 1600]);
    const late = monopoly.onTimeout!(s, ctx(seededRng(1), s.trade!.deadline));
    expect([late.trade, late.current]).toEqual([null, 0]);
    expect(ok(start(), 'a', { ...offer, giveTiles: [3, 3] })).toBe(false);
  });
  const broke = () => roll(seat(start(3, { owned: { 1: 0, 3: 1, 39: 0 }, buildings: { 3: 5 } }), 0, { cash: 10 }), 1, 2); // rent 450
  it('debt: mortgaging enough pays automatically', () => {
    let s = broke();
    expect([s.phase, s.debt]).toEqual(['debt', { amount: 450, creditor: 1 }]);
    expect(ok(s, 'a', { type: 'pay_debt' })).toBe(false);
    expect(ok(s, 'c', { type: 'bankrupt' })).toBe(false);
    s = go(s, 'a', { type: 'mortgage', tile: 39 });
    s = seat(s, 0, { cash: 500 });
    s = go(s, 'a', { type: 'pay_debt' });
    expect([s.phase, s.seats[0]!.cash, s.current]).toEqual(['idle', 50, 1]);
  });
  it('bankruptcy hands deeds and cash to the creditor; timeout does the same', () => {
    for (const s of [go(broke(), 'a', { type: 'bankrupt' }), monopoly.onTimeout!(broke(), ctx(seededRng(1), 10_000_000))]) {
      expect([s.seats[0]!.bankrupt, s.owned[1], s.owned[39], s.current]).toEqual([true, 1, 1, 1]);
    }
  });
  it('surrender returns deeds to the bank unmortgaged; last one standing wins', () => {
    const s = go(start(2, { owned: { 1: 0 }, mortgaged: { 1: true } }), 'a', { type: 'bankrupt' });
    expect([s.owned[1], s.mortgaged[1]]).toEqual([undefined, undefined]);
    expect(monopoly.checkOutcome(s)).toMatchObject({ winnerIds: ['b'], reason: 'last_standing' });
  });
  it('round limit: richest wins', () => {
    const s = roll(start(2, { round: 30, current: 1, owned: { 39: 0 } }), 4, 6);
    expect(netWorth(s, 0)).toBe(1900);
    expect(monopoly.checkOutcome(s)).toMatchObject({ winnerIds: ['a'], reason: 'round_limit' });
  });
});

/** Random bot over every action type, including trades and surrender-free management. */
describe('monopoly full bot matches', () => {
  it('always terminates at 2 and 6 players, money and ownership stay sane', { timeout: 60_000 }, () => {
    const seen = new Set<string>();
    for (const n of [2, 6]) {
      for (let seed = 1; seed <= 6; seed++) {
        const rng = seededRng(seed);
        let now = 1000;
        const c = () => ({ now, rng });
        let s = monopoly.createInitialState({ playerIds: ids.slice(0, n), settings: { roundLimit: seed % 2 ? 80 : 30 } }, c());
        let step = 0;
        for (; step < 20_000 && !monopoly.checkOutcome(s); step++) {
          now += 100;
          const i = rng.int(n);
          const tile = rng.int(TILES.length);
          const mine = Object.keys(s.owned).map(Number).filter((t) => s.owned[t] === i);
          const theirs = Object.keys(s.owned).map(Number).filter((t) => s.owned[t] === (i + 1) % n);
          const random: MonopolyAction[] = [
            { type: 'build', tile: mine[rng.int(mine.length || 1)] ?? tile },
            { type: 'sell', tile },
            { type: 'mortgage', tile: mine[0] ?? tile },
            { type: 'unmortgage', tile: mine[0] ?? tile },
            { type: 'trade_offer', to: (i + 1) % n, giveCash: rng.int(50), getCash: 0, giveTiles: mine.slice(0, 1), getTiles: theirs.slice(0, 1), giveCards: 0, getCards: 0 },
            { type: 'trade_accept' },
          ];
          const cur = s.auction ? s.auction.bidder : s.current;
          const main: MonopolyAction[] = [
            { type: 'jail_card' }, { type: 'card_ok' }, { type: 'pay_debt' },
            ...(rng.int(3) ? [{ type: 'buy' } as const] : [{ type: 'decline' } as const]),
            { type: 'bid', amount: (s.auction?.highest ?? 0) + 1 + rng.int(60) },
            { type: 'pass' }, { type: 'roll' }, { type: 'decline' }, { type: 'bankrupt' },
          ];
          const side = random[rng.int(random.length)]!;
          if (rng.int(3) === 0 && monopoly.validateAction(s, ids[i]!, side, c()).ok) {
            s = monopoly.applyAction(s, ids[i]!, side, c());
            seen.add(side.type);
          } else {
            const debtor = s.phase === 'debt';
            const sale = debtor && Object.keys(s.owned).map(Number).filter((t) => s.owned[t] === cur)
              .flatMap((t) => [{ type: 'sell', tile: t }, { type: 'mortgage', tile: t }] as const)
              .find((a) => monopoly.validateAction(s, ids[cur]!, a, c()).ok);
            const move = sale || main.find((a) => (a.type !== 'bankrupt' || debtor) && monopoly.validateAction(s, ids[cur]!, a, c()).ok);
            expect(move, `stuck: ${s.phase}`).toBeTruthy();
            s = monopoly.applyAction(s, ids[cur]!, move as MonopolyAction, c());
            seen.add((move as MonopolyAction).type);
          }
          for (const p of s.seats) expect(p.cash).toBeGreaterThanOrEqual(0);
          for (const owner of Object.values(s.owned)) expect(s.seats[owner]!.bankrupt).toBe(false);
          if (!s.winner) expect(s.seats[s.current]!.bankrupt && s.phase !== 'auction').toBe(false);
          expect(JSON.parse(JSON.stringify(s))).toEqual(s);
        }
        expect(monopoly.checkOutcome(s), `${n}p seed ${seed} after ${step}`).not.toBeNull();
      }
    }
    for (const type of ['buy', 'decline', 'bid', 'card_ok', 'build', 'mortgage', 'trade_accept']) expect(seen, type).toContain(type);
  });
  it('an all-AFK table still ends by timeouts', () => {
    for (const n of [2, 6]) {
      const rng = seededRng(9);
      let s = start(n);
      for (let k = 0; k < 20_000 && !s.winner; k++) s = monopoly.onTimeout!(s, { now: monopoly.nextDeadline!(s)!, rng });
      expect(monopoly.checkOutcome(s)).not.toBeNull();
    }
  });
});
