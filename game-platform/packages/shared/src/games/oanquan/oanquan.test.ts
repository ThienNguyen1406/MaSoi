import { describe, expect, it } from 'vitest';
import { seededRng } from '../../rng';
import { oanquan, type OanQuanState } from './index';

const A = 'alice', B = 'bob';
const ctx = (now = 1000, seed = 1) => ({ now, rng: seededRng(seed) });
const start = (settings: Record<string, unknown> = {}) =>
  oanquan.createInitialState({ playerIds: [A, B], settings: oanquan.parseSettings(settings) }, ctx());

/** A custom board. dan: 12 counts (0 quan, 1..5 A, 6 quan, 7..11 B). */
const board = (dan: number[], over: Partial<OanQuanState> = {}, settings: Record<string, unknown> = {}): OanQuanState => ({
  ...start(settings), dan, ...over,
});

const code = (s: OanQuanState, p: string, a: unknown) => {
  const r = oanquan.validateAction(s, p, a, ctx());
  return r.ok ? 'OK' : r.code;
};

function move(s: OanQuanState, pit: number, dir: 'left' | 'right'): OanQuanState {
  const p = s.turn!;
  const a = { type: 'sow', pit, dir };
  expect(oanquan.validateAction(s, p, a, ctx())).toEqual({ ok: true });
  const snap = JSON.stringify(s);
  const next = oanquan.applyAction(s, p, a, ctx(2000));
  expect(JSON.stringify(s)).toBe(snap); // input not mutated
  return next;
}

const total = (s: OanQuanState) => s.dan.reduce((x, y) => x + y, 0) + s.captured[0].dan + s.captured[1].dan;
const quans = (s: OanQuanState) => s.quanStone.filter(Boolean).length + s.captured[0].quan + s.captured[1].quan;

describe('oanquan', () => {
  it('parses settings with defaults', () => {
    expect(oanquan.parseSettings(undefined)).toEqual({ quanValue: 10, allowQuanNon: false, turnSeconds: 30 });
    expect(oanquan.parseSettings({ quanValue: 5, allowQuanNon: true, turnSeconds: 0 })).toEqual({ quanValue: 5, allowQuanNon: true, turnSeconds: 0 });
    for (const bad of [{ quanValue: 4 }, { quanValue: 21 }, { turnSeconds: 5 }, { allowQuanNon: 'yes' }]) expect(() => oanquan.parseSettings(bad)).toThrow();
  });

  it('starts with 5 dân per square and two quan stones', () => {
    const s = start();
    expect(s.dan).toEqual([0, 5, 5, 5, 5, 5, 0, 5, 5, 5, 5, 5]);
    expect(s.quanStone).toEqual([true, true]);
    expect(s.turn).toBe(A);
    expect(oanquan.nextDeadline!(s)).toBe(1000 + 30_000);
  });

  it('sows one per square and stops before a quan with stones', () => {
    const s = move(board([0, 0, 0, 2, 0, 0, 0, 1, 1, 1, 1, 1]), 3, 'right');
    expect(s.dan).toEqual([0, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 1]);
    expect(s.lastMove?.steps).toEqual([{ t: 'pick', at: 3, n: 2 }, { t: 'drop', at: 4 }, { t: 'drop', at: 5 }]);
    expect(s.lastMove?.before.dan[3]).toBe(2);
    expect(s.turn).toBe(B);
    expect(s.deadline).toBe(2000 + 30_000);
  });

  it('sows left (wrapping into the quan) and seat 1 "right" goes toward quan 0', () => {
    let s = move(board([0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1]), 2, 'left');
    expect(s.dan.slice(0, 3)).toEqual([0, 1, 0]);
    s = move(s, 10, 'right');
    expect(s.dan[11]).toBe(2);
    expect(s.dan[10]).toBe(0);
    expect(s.turn).toBe(A);
  });

  it('scoops the next square and keeps sowing', () => {
    const s = move(board([0, 1, 0, 2, 0, 0, 0, 1, 1, 1, 1, 1]), 1, 'right');
    expect(s.dan.slice(1, 6)).toEqual([0, 1, 0, 1, 1]);
    expect(s.lastMove?.steps.filter((x) => x.t === 'pick')).toHaveLength(2);
  });

  it('stops on two empty squares in a row', () => {
    const s = move(board([0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1]), 1, 'right');
    expect(s.captured[0]).toEqual({ dan: 0, quan: 0 });
    expect(s.dan.slice(1, 6)).toEqual([0, 1, 0, 0, 0]);
  });

  const chain = [0, 1, 0, 0, 3, 0, 4, 0, 2, 1, 1, 1];
  it('captures after an empty square; quan non (<5 dân) is not capturable by default', () => {
    const s = move(board(chain), 1, 'right');
    expect(s.captured[0]).toEqual({ dan: 3, quan: 0 });
    expect(s.dan[6]).toBe(4);
    expect(s.quanStone).toEqual([true, true]);
  });

  it('allowQuanNon: chain captures through the quan and beyond', () => {
    const s = move(board(chain, {}, { allowQuanNon: true }), 1, 'right');
    expect(s.captured[0]).toEqual({ dan: 3 + 4 + 2, quan: 1 });
    expect(s.quanStone).toEqual([true, false]);
    expect(s.lastMove?.steps.filter((x) => x.t === 'capture').map((x) => x.at)).toEqual([4, 6, 8]);
    expect(s.dan[9]).toBe(1);
    expect(oanquan.checkOutcome(s)).toBeNull();
  });

  it('a quan with 5+ dân is captured even without allowQuanNon', () => {
    const s = move(board([0, 1, 0, 0, 3, 0, 5, 0, 2, 1, 1, 1]), 1, 'right');
    expect(s.captured[0]).toEqual({ dan: 10, quan: 1 });
  });

  it('rải: empty row refilled from own pile at turn start', () => {
    const s = move(board([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], { captured: [{ dan: 0, quan: 0 }, { dan: 7, quan: 0 }] }), 4, 'right');
    expect(s.turn).toBe(B);
    expect(s.dan.slice(7)).toEqual([1, 1, 1, 1, 1]);
    expect(s.captured[1].dan).toBe(2);
    expect(s.debt).toEqual([0, 0]);
    expect(s.lastMove?.steps.at(-1)).toEqual({ t: 'rai', seat: 1, borrowed: 0 });
  });

  it('rải: borrows the shortfall from the opponent, repaid at the end', () => {
    const s = move(board([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], { captured: [{ dan: 10, quan: 0 }, { dan: 2, quan: 0 }] }), 4, 'right');
    expect(s.captured).toEqual([{ dan: 7, quan: 0 }, { dan: 0, quan: 0 }]);
    expect(s.debt).toEqual([0, 3]);
    expect(s.lastMove?.steps.at(-1)).toEqual({ t: 'rai', seat: 1, borrowed: 3 });
  });

  it('ends when neither pile can fund rải', () => {
    const s = move(board([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], { captured: [{ dan: 3, quan: 0 }, { dan: 1, quan: 0 }] }), 4, 'right');
    expect(oanquan.checkOutcome(s)).toMatchObject({ reason: 'no_stones', winnerIds: [A] });
    expect(s.turn).toBeNull();
  });

  it('ends when both quan are gone: sweep, repay debt, score', () => {
    // quan 0 already taken by A; A's move captures quan 6 (6 dân), then 7 has stones -> stop.
    const s = move(board([0, 0, 0, 1, 0, 0, 6, 2, 0, 0, 0, 0], {
      quanStone: [false, true],
      captured: [{ dan: 10, quan: 1 }, { dan: 20, quan: 0 }],
      debt: [0, 3],
    }), 3, 'right');
    // A: 10 + 6 captured + 1 swept + 3 repaid = 20 dân, 2 quan -> 40. B: 20 + 2 swept - 3 = 19.
    expect(s.captured).toEqual([{ dan: 20, quan: 2 }, { dan: 19, quan: 0 }]);
    expect(s.dan.every((n) => n === 0)).toBe(true);
    expect(oanquan.checkOutcome(s)).toEqual({ status: 'WIN', winnerIds: [A], scores: { [A]: 40, [B]: 19 }, reason: 'quan_gone' });
    expect(s.deadline).toBeNull();
    expect(code(s, B, { type: 'sow', pit: 7, dir: 'left' })).toBe('GAME_OVER');
  });

  it('equal totals are a draw; quanValue setting is applied', () => {
    const s = move(board([0, 0, 0, 1, 0, 0, 6, 2, 0, 0, 0, 0], {
      quanStone: [false, true],
      captured: [{ dan: 0, quan: 1 }, { dan: 15, quan: 0 }],
    }, { quanValue: 5 }), 3, 'right');
    // A: 7 dân + 2*5 = 17, B: 17
    expect(oanquan.checkOutcome(s)).toMatchObject({ status: 'DRAW', winnerIds: [], scores: { [A]: 17, [B]: 17 } });
  });

  it('timeout plays a random legal move for the player to move', () => {
    const s = start();
    expect(oanquan.onTimeout!(s, ctx(1000 + 29_999))).toBe(s);
    const t = oanquan.onTimeout!(s, ctx(1000 + 30_000, 7));
    expect(t.lastMove?.seat).toBe(0);
    expect(t.lastMove!.pit).toBeGreaterThanOrEqual(1);
    expect(t.lastMove!.pit).toBeLessThanOrEqual(5);
    expect(t.turn).toBe(B);
    expect(oanquan.onTimeout!(start({ turnSeconds: 0 }), ctx(1e12))).toMatchObject({ turn: A, lastMove: null });
  });

  it('random playouts conserve stones and always finish', () => {
    for (let seed = 1; seed <= 30; seed++) {
      let s = start();
      let n = 0;
      while (!s.finished) {
        s = oanquan.onTimeout!(s, ctx(s.deadline!, seed * 1000 + n));
        if (!s.finished) {
          expect(total(s)).toBe(50);
          expect(quans(s)).toBe(2);
        }
        expect(++n).toBeLessThan(2000);
      }
      const sc = s.finished.scores!;
      expect(sc[A]! + sc[B]!).toBe(50 + 20);
    }
  });

  it('player leaving forfeits', () => {
    const s = oanquan.onPlayerLeave!(start(), A, ctx());
    expect(oanquan.checkOutcome(s)).toMatchObject({ status: 'WIN', winnerIds: [B], reason: 'left' });
  });

  it('rejects invalid moves without mutating', () => {
    const s = board([0, 5, 0, 5, 5, 5, 0, 5, 5, 5, 5, 5]);
    const snap = JSON.stringify(s);
    expect(code(s, B, { type: 'sow', pit: 7, dir: 'left' })).toBe('NOT_YOUR_TURN');
    for (const pit of [0, 6, 7, 11, 12, -1]) expect(code(s, A, { type: 'sow', pit, dir: 'left' })).toBe('NOT_YOUR_SQUARE');
    expect(code(s, A, { type: 'sow', pit: 2, dir: 'right' })).toBe('EMPTY_SQUARE');
    expect(code(s, 'eve', { type: 'sow', pit: 1, dir: 'left' })).toBe('NOT_A_PLAYER');
    for (const bad of [null, {}, 'sow', { type: 'sow', pit: 1 }, { type: 'sow', pit: 1, dir: 'up' }, { type: 'sow', pit: 1.5, dir: 'left' }, { type: 'sow', pit: '1', dir: 'left' }])
      expect(code(s, A, bad)).toBe('BAD_ACTION');
    expect(code(s, A, { type: 'sow', pit: 1, dir: 'left' })).toBe('OK');
    expect(JSON.stringify(s)).toBe(snap);
  });
});
