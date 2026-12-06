import { describe, expect, it } from 'vitest';
import { seededRng } from '../../rng';
import type { GameEngine } from '../../engine';
import type { GnState } from './adapter';
import { gn_blackjack } from './games/blackjack';
import { gn_texas } from './games/texas';
import { gn_liarsdice } from './games/liarsdice';
import { gn_liarsbar } from './games/liarsbar';
import { gn_bigtwo } from './games/bigtwo';
import { gn_hearts } from './games/hearts';

const ctx = (now = 1_000, seed = 1) => ({ now, rng: seededRng(seed) });
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const start = (e: GameEngine<GnState>, n: number, seed = 1) => e.createInitialState({ playerIds: ids(n), settings: {} }, ctx(1_000, seed));
const apply = (e: GameEngine<GnState>, s: GnState, seat: number, action: unknown) => {
  expect(e.validateAction(s, `p${seat}`, action, ctx())).toEqual({ ok: true });
  return e.applyAction(s, `p${seat}`, action, ctx());
};
const rejects = (e: GameEngine<GnState>, s: GnState, seat: number, action: unknown, code: string) => {
  const before = JSON.stringify(s);
  expect(e.validateAction(s, `p${seat}`, action, ctx())).toMatchObject({ ok: false, code });
  expect(JSON.stringify(s)).toBe(before);
};
const leave = (e: GameEngine<GnState>, s: GnState, seat: number) => e.onPlayerLeave!(s, `p${seat}`, ctx());

/** No card id of another seat's hand shows up in the public view or in `viewer`'s private view. */
function expectHandsHidden(e: GameEngine<GnState>, s: GnState, hands: { id: string }[][], viewer = 0) {
  const pub = JSON.stringify(e.getPublicState(s));
  const priv = JSON.stringify(e.getPrivateState(s, `p${viewer}`));
  hands.forEach((hand, seat) => {
    for (const c of hand) {
      const token = JSON.stringify(c.id);
      expect(pub.includes(token)).toBe(false);
      if (seat !== viewer) expect(priv.includes(token)).toBe(false);
      else expect(priv.includes(token)).toBe(true);
    }
  });
}

const ENGINES = { blackjack: gn_blackjack, texas: gn_texas, liarsdice: gn_liarsdice, liarsbar: gn_liarsbar, bigtwo: gn_bigtwo, hearts: gn_hearts };

describe('GameNest card / dice games', () => {
  it('start at min and max players with an onLeave hook', () => {
    expect(Object.fromEntries(Object.entries(ENGINES).map(([k, e]) => [k, [e.meta.minPlayers, e.meta.maxPlayers]]))).toEqual({
      blackjack: [1, 6], texas: [2, 8], liarsdice: [2, 6], liarsbar: [2, 6], bigtwo: [3, 4], hearts: [4, 4],
    });
    for (const e of Object.values(ENGINES)) {
      expect(e.onPlayerLeave).toBeTypeOf('function');
      for (const n of [e.meta.minPlayers, e.meta.maxPlayers]) {
        const s = start(e, n);
        expect(e.checkOutcome(s)).toBeNull();
        expect(e.getPrivateState(s, 'p0')).not.toBeNull();
      }
    }
  });

  describe('blackjack', () => {
    it('bets, rejects a bad bet, hides the hole card', () => {
      let s = start(gn_blackjack, 2);
      rejects(gn_blackjack, s, 0, { type: 'bet', amount: 7 }, 'bj_invalid_bet');
      s = apply(gn_blackjack, s, 0, { type: 'bet', amount: 10 });
      rejects(gn_blackjack, s, 0, { type: 'bet', amount: 10 }, 'bj_already_bet');
      s = apply(gn_blackjack, s, 1, { type: 'bet', amount: 25 });
      if (s.gn.phase === 'play') {
        expect((gn_blackjack.getPublicState(s) as any).view.dealerHand[1]).toBeNull();
        expect(JSON.stringify(gn_blackjack.getPublicState(s))).not.toContain('"shoe":[');
        expect((gn_blackjack.getPrivateState(s, 'p1') as any).view.dealerHand[1]).toBeNull();
      }
    });

    it('a leaver forfeits: 2 players -> the other wins; 3 players -> the round goes on', () => {
      const s2 = leave(gn_blackjack, start(gn_blackjack, 2), 0);
      expect(gn_blackjack.checkOutcome(s2)).toMatchObject({ status: 'WIN', winnerIds: ['p1'] });

      let s = apply(gn_blackjack, start(gn_blackjack, 3), 0, { type: 'bet', amount: 10 });
      s = leave(gn_blackjack, s, 1);
      expect(gn_blackjack.checkOutcome(s)).toBeNull();
      s = apply(gn_blackjack, s, 2, { type: 'bet', amount: 10 }); // last pending bet deals
      expect(['play', 'settle']).toContain(s.gn.phase);
      if (s.gn.phase === 'play') {
        expect([0, 2]).toContain(s.gn.currentPlayer);
        s = leave(gn_blackjack, s, s.gn.currentPlayer);
        expect(gn_blackjack.checkOutcome(s)).toMatchObject({ status: 'WIN' });
      }
    });

    it('a mid-round leave keeps the turn clock moving', () => {
      let s = apply(gn_blackjack, start(gn_blackjack, 3), 0, { type: 'bet', amount: 10 });
      s = leave(gn_blackjack, s, 2);
      const d = gn_blackjack.nextDeadline!(s);
      expect(d).toBeGreaterThan(0);
      s = gn_blackjack.onTimeout!(s, ctx(d!)); // p1 auto-bets, cards are dealt
      expect(s.gn.phase).not.toBe('bet');
      expect(gn_blackjack.nextDeadline!(s) ?? 1).toBeGreaterThan(0);
    });
  });

  describe('texas', () => {
    it('plays, rejects out of turn, hides hole cards', () => {
      let s = start(gn_texas, 3);
      const cur = s.gn.currentPlayer as number;
      rejects(gn_texas, s, (cur + 1) % 3, { action: 'call' }, 'g_not_your_turn');
      expectHandsHidden(gn_texas, s, s.gn.hands, (cur + 1) % 3);
      s = apply(gn_texas, s, cur, { action: 'call' });
      expect(s.gn.currentPlayer).not.toBe(cur);
    });

    it('a hand ending does not end the match; the next hand is dealt on timeout', () => {
      let s = start(gn_texas, 3);
      const chips = [...s.gn.chips].reduce((a: number, b: number) => a + b, 0) + s.gn.pot;
      s = apply(gn_texas, s, s.gn.currentPlayer, { action: 'fold' });
      s = apply(gn_texas, s, s.gn.currentPlayer, { action: 'fold' });
      expect(s.gn.phase).toBe('showdown');
      expect(gn_texas.checkOutcome(s)).toBeNull();
      expect((gn_texas.getPublicState(s) as any).view.winner).toBeTypeOf('number');
      rejects(gn_texas, s, 0, { action: 'check' }, 'tx_showdown_start_new');
      const d = gn_texas.nextDeadline!(s)!;
      expect(d).toBeGreaterThan(1_000);
      s = gn_texas.onTimeout!(s, ctx(d));
      expect(s.gn.handNumber).toBe(2);
      expect(s.gn.phase).toBe('preflop');
      expect(s.gn.chips.reduce((a: number, b: number) => a + b, 0) + s.gn.pot).toBe(chips);
      expect(gn_texas.nextDeadline!(s)).toBeNull();
    });

    it('a leaver folds: heads-up the other wins, 3-handed the hand goes on', () => {
      const h = start(gn_texas, 2);
      expect(gn_texas.checkOutcome(leave(gn_texas, h, h.gn.currentPlayer))).toMatchObject({ status: 'WIN' });

      let s = start(gn_texas, 3);
      const cur = s.gn.currentPlayer as number;
      s = leave(gn_texas, s, cur);
      expect(gn_texas.checkOutcome(s)).toBeNull();
      expect(s.gn.currentPlayer).not.toBe(cur);
      expect(s.gn.folded[s.gn.currentPlayer]).toBe(false);
      // finish the hand, the next one deals the leaver out, and the last leave ends the session
      s = apply(gn_texas, s, s.gn.currentPlayer, { action: 'fold' });
      s = gn_texas.onTimeout!(s, ctx(gn_texas.nextDeadline!(s)!));
      expect(s.gn.out[cur]).toBe(true);
      const other = [0, 1, 2].find((i) => i !== cur && i !== s.gn.currentPlayer)!;
      s = leave(gn_texas, s, s.gn.currentPlayer);
      expect(gn_texas.checkOutcome(s)).toMatchObject({ status: 'WIN', winnerIds: [`p${other}`] });
    });
  });

  describe('liarsdice', () => {
    it('bids, rejects a low bid, hides dice', () => {
      let s = start(gn_liarsdice, 3);
      const cur = s.gn.currentPlayer as number;
      rejects(gn_liarsdice, s, (cur + 1) % 3, { type: 'bid', qty: 1, face: 2 }, 'not_your_turn');
      s = apply(gn_liarsdice, s, cur, { type: 'bid', qty: 2, face: 3 });
      rejects(gn_liarsdice, s, s.gn.currentPlayer, { type: 'bid', qty: 1, face: 6 }, 'ld_bid_too_low');
      const pub = (gn_liarsdice.getPublicState(s) as any).view;
      const priv = (gn_liarsdice.getPrivateState(s, 'p0') as any).view;
      expect(pub.dice.flat().every((d: unknown) => d === null)).toBe(true);
      expect(priv.dice[0]).toEqual(s.gn.dice[0]);
      expect(priv.dice[1].every((d: unknown) => d === null)).toBe(true);
    });

    it('a leaver loses its dice; the round restarts with a live player', () => {
      const h = start(gn_liarsdice, 2);
      expect(gn_liarsdice.checkOutcome(leave(gn_liarsdice, h, 0))).toMatchObject({ status: 'WIN', winnerIds: ['p1'] });
      let s = start(gn_liarsdice, 3);
      const cur = s.gn.currentPlayer as number;
      s = leave(gn_liarsdice, s, cur);
      expect(gn_liarsdice.checkOutcome(s)).toBeNull();
      expect(s.gn.diceCounts[cur]).toBe(0);
      expect(s.gn.currentPlayer).not.toBe(cur);
      apply(gn_liarsdice, s, s.gn.currentPlayer, { type: 'bid', qty: 1, face: 2 });
    });
  });

  describe('liarsbar', () => {
    it('plays a card, rejects foreign cards, hides hands and the bullet', () => {
      let s = start(gn_liarsbar, 3);
      const cur = s.gn.currentPlayer as number;
      const other = (cur + 1) % 3;
      expectHandsHidden(gn_liarsbar, s, s.gn.hands, other);
      expect(JSON.stringify(gn_liarsbar.getPublicState(s))).not.toContain('_bulletChamber');
      rejects(gn_liarsbar, s, cur, { action: 'play', cardIds: [s.gn.hands[other][0].id] }, 'lb_card_not_in_hand');
      s = apply(gn_liarsbar, s, cur, { action: 'play', cardIds: [s.gn.hands[cur][0].id] });
      expect(s.gn.currentPlayer).not.toBe(cur);
    });

    it('a leaver is out; the round moves on or the last one wins', () => {
      const h = start(gn_liarsbar, 2);
      expect(gn_liarsbar.checkOutcome(leave(gn_liarsbar, h, 1))).toMatchObject({ status: 'WIN', winnerIds: ['p0'] });
      let s = start(gn_liarsbar, 3);
      const cur = s.gn.currentPlayer as number;
      s = leave(gn_liarsbar, s, cur);
      expect(gn_liarsbar.checkOutcome(s)).toBeNull();
      expect(s.gn.alive[s.gn.currentPlayer]).toBe(true);
      expect(s.gn.currentPlayer).not.toBe(cur);
      apply(gn_liarsbar, s, s.gn.currentPlayer, { action: 'play', cardIds: [s.gn.hands[s.gn.currentPlayer][0].id] });
    });
  });

  describe('bigtwo', () => {
    it('opens with the 3 of diamonds, rejects other leads, hides hands', () => {
      let s = start(gn_bigtwo, 4);
      const cur = s.gn.currentPlayer as number;
      expectHandsHidden(gn_bigtwo, s, s.gn.hands, (cur + 1) % 4);
      const notD3 = s.gn.hands[cur].find((c: { id: string }) => c.id !== '3d').id;
      rejects(gn_bigtwo, s, cur, { cards: [notD3] }, 'bt_first_must_have_d3');
      rejects(gn_bigtwo, s, cur, { pass: true }, 'bt_must_lead');
      s = apply(gn_bigtwo, s, cur, { cards: ['3d'] });
      expect(s.gn.currentPlayer).toBe((cur + 1) % 4);
    });

    it('a leaver is skipped (even holding the 3 of diamonds); the last seat wins', () => {
      let s = start(gn_bigtwo, 3);
      const cur = s.gn.currentPlayer as number;
      s = leave(gn_bigtwo, s, cur);
      expect(gn_bigtwo.checkOutcome(s)).toBeNull();
      const next = s.gn.currentPlayer as number;
      expect(next).not.toBe(cur);
      s = apply(gn_bigtwo, s, next, { cards: [s.gn.hands[next][0].id] }); // free lead
      expect(s.gn.currentPlayer).not.toBe(cur);
      s = apply(gn_bigtwo, s, s.gn.currentPlayer, { pass: true });
      expect(s.gn.currentPlayer).toBe(next); // back to the leader, skipping the leaver
      s = leave(gn_bigtwo, s, next);
      const last = [0, 1, 2].find((i) => i !== cur && i !== next)!;
      expect(gn_bigtwo.checkOutcome(s)).toMatchObject({ status: 'WIN', winnerIds: [`p${last}`] });
    });
  });

  describe('hearts', () => {
    it('passes three cards, rejects two, hides hands', () => {
      let s = start(gn_hearts, 4);
      expectHandsHidden(gn_hearts, s, s.gn.hands, 1);
      const hand = s.gn.hands[0].map((c: { id: string }) => c.id);
      rejects(gn_hearts, s, 0, { cards: hand.slice(0, 2) }, 'ht_select_3_to_pass');
      s = apply(gn_hearts, s, 0, { cards: hand.slice(0, 3) });
      expect(s.gn.passSubmissions[0]).toEqual(hand.slice(0, 3));
    });

    it('a leaver is auto-played; a lone remaining seat wins', () => {
      let s = leave(gn_hearts, start(gn_hearts, 4), 0);
      expect(s.gn.passSubmissions[0]).toHaveLength(3);
      for (const seat of [1, 2, 3]) s = apply(gn_hearts, s, seat, { pass: true });
      expect(s.gn.phase).toBe('playing');
      expect(s.gn.currentPlayer).not.toBe(0);
      rejects(gn_hearts, s, 0, { pass: true }, 'g_game_over');
      // play the hand out through the fallback move; the leaver never blocks
      for (let i = 0; i < 60 && s.gn.round === 1; i++) s = apply(gn_hearts, s, s.gn.currentPlayer, { pass: true });
      expect(s.gn.round).toBe(2);
      s = leave(gn_hearts, s, 1);
      expect(gn_hearts.checkOutcome(s)).toBeNull();
      s = leave(gn_hearts, s, 2);
      expect(gn_hearts.checkOutcome(s)).toMatchObject({ status: 'WIN', winnerIds: ['p3'], reason: 'opponent_left' });
    });
  });
});
