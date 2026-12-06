import { describe, expect, it } from 'vitest';
import type { GameEngine } from '../../engine';
import { seededRng } from '../../rng';
import type { GnState } from './adapter';
import { gn_undercover } from './games/undercover';
import { gn_numberbomb } from './games/numberbomb';
import { gn_truthdare } from './games/truthdare';
import { gn_flightchess } from './games/flightchess';
import { gn_game2048 } from './games/game2048';
import { gn_minesweeper } from './games/minesweeper';
import { gn_sudoku } from './games/sudoku';
import { gn_sheeptile } from './games/sheeptile';
import { gn_twentyfour } from './games/twentyfour';

const ctx = (now = 1_000, seed = 1) => ({ now, rng: seededRng(seed) });
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const VI = /[ạảãàáâậầấẩẫăắằặẳẵđẹẻẽèéêếềểễệịỉĩìíọỏõòóôốồổỗộơớờởỡợụủũùúưứừửữựỳýỵỷỹ]/i;

type Move = [string, Record<string, unknown>];
type G = Record<string, any>;

/** Any seat that is still in the game, as a player id. */
const firstIn = (s: GnState, out: (gn: G, i: number) => boolean) => s.players.find((_, i) => !out(s.gn, i))!;

// Find (a op b ...) = 24 for the 24 game test.
function solve24(nums: { v: number; e: string }[]): string | null {
  if (nums.length === 1) return Math.abs(nums[0]!.v - 24) < 1e-6 ? nums[0]!.e : null;
  for (let i = 0; i < nums.length; i++)
    for (let j = 0; j < nums.length; j++) {
      if (i === j) continue;
      const a = nums[i]!, b = nums[j]!;
      const rest = nums.filter((_, k) => k !== i && k !== j);
      const opts = [
        { v: a.v + b.v, e: `(${a.e}+${b.e})` },
        { v: a.v - b.v, e: `(${a.e}-${b.e})` },
        { v: a.v * b.v, e: `(${a.e}*${b.e})` },
        ...(b.v !== 0 ? [{ v: a.v / b.v, e: `(${a.e}/${b.e})` }] : []),
      ];
      for (const o of opts) {
        const r = solve24([o, ...rest]);
        if (r) return r;
      }
    }
  return null;
}

interface Case {
  engine: GameEngine<GnState>;
  /** A legal move for a seat still in the game. */
  legal(s: GnState): Move;
  /** An illegal move and the error code it must give. */
  illegal(s: GnState): [string, unknown, string];
}

const CASES: Record<string, Case> = {
  undercover: {
    engine: gn_undercover,
    legal: (s) => [s.players[s.gn.speakers[s.gn.speakerPos]]!, { type: 'done' }],
    illegal: (s) => [s.players[(s.gn.speakers[s.gn.speakerPos] + 1) % s.players.length]!, { type: 'done' }, 'uc_not_your_speech'],
  },
  numberbomb: {
    engine: gn_numberbomb,
    legal: (s) => [s.players[s.gn.currentPlayer]!, { guess: s.gn.low }],
    illegal: (s) => [s.players[s.gn.currentPlayer]!, { guess: 0 }, 'nb_invalid_guess'],
  },
  truthdare: {
    engine: gn_truthdare,
    legal: (s) => [s.players[0]!, { action: 'draw', kind: 'truth' }],
    illegal: (s) => [s.players[0]!, { action: 'steal' }, 'g_unknown_action'],
  },
  flightchess: {
    engine: gn_flightchess,
    legal: (s) => [s.players[s.gn.currentPlayer]!, { action: 'roll' }],
    illegal: (s) => [s.players[(s.gn.currentPlayer + 1) % s.players.length]!, { action: 'roll' }, 'g_not_your_turn'],
  },
  game2048: {
    engine: gn_game2048,
    legal: (s) => {
      const p = firstIn(s, (gn, i) => !gn.alive[i]);
      const dir = ['up', 'down', 'left', 'right'].find((d) => gn_game2048.validateAction(s, p, { dir: d }, ctx()).ok);
      return [p, { dir }];
    },
    illegal: (s) => [s.players[0]!, { dir: 'sideways' }, 'g2048_bad_dir'],
  },
  minesweeper: {
    engine: gn_minesweeper,
    legal: (s) => [firstIn(s, (gn, i) => !gn.alive[i]), { action: 'flag', row: 0, col: 0 }],
    illegal: (s) => [s.players[0]!, { action: 'reveal', row: 99, col: 0 }, 'ms_out_of_bounds'],
  },
  sudoku: {
    engine: gn_sudoku,
    legal: (s) => {
      const gn = s.gn;
      for (let r = 0; r < 9; r++)
        for (let c = 0; c < 9; c++)
          if (!gn.given[r][c]) return [firstIn(s, (g, i) => g.eliminated[i]), { row: r, col: c, val: gn.solution[r][c] }];
      throw new Error('no blank');
    },
    illegal: (s) => {
      const gn = s.gn;
      for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (gn.given[r][c]) return [s.players[0]!, { row: r, col: c, val: 1 }, 'su_illegal_cell'];
      throw new Error('no given');
    },
  },
  sheeptile: {
    engine: gn_sheeptile,
    legal: (s) => {
      const p = firstIn(s, (gn, i) => gn.players[i].eliminated);
      const me = s.gn.players[s.players.indexOf(p)];
      const tiles = (s.gn.layout as G[]).filter((t) => t.level === me.level && !me.removed[t.id]);
      const open = tiles.find((t) => !tiles.some((o) => o !== t && o.z > t.z && Math.abs(o.x - t.x) < 1 && Math.abs(o.y - t.y) < 1))!;
      return [p, { type: 'pick', tileId: open.id }];
    },
    illegal: (s) => [s.players[0]!, { type: 'pick', tileId: -5 }, 'st_tile_not_found'],
  },
  twentyfour: {
    engine: gn_twentyfour,
    legal: (s) => [
      firstIn(s, (gn, i) => !!gn.left?.[i]),
      s.gn.phase === 'round_end'
        ? { type: 'next_round' }
        : { expression: solve24((s.gn.numbers as number[]).map((v) => ({ v, e: String(v) })))! },
    ],
    illegal: (s) => [s.players[0]!, { expression: '1+2+3+4' }, (s.gn.numbers as number[]).slice().sort().join() === '1,2,3,4' ? 'tf_not_24' : 'tf_wrong_numbers'],
  },
};

describe('GameNest party and puzzle games', () => {
  for (const [code, { engine, legal, illegal }] of Object.entries(CASES)) {
    describe(code, () => {
      for (const n of [engine.meta.minPlayers, engine.meta.maxPlayers]) {
        it(`starts with ${n} players, takes a legal move and rejects an illegal one`, () => {
          const s = engine.createInitialState({ playerIds: ids(n), settings: {} }, ctx(1_000, n));
          expect(engine.checkOutcome(s)).toBeNull();
          const before = JSON.stringify(s);
          const [bad, badAction, code] = illegal(s);
          expect(engine.validateAction(s, bad, badAction, ctx())).toMatchObject({ ok: false, code });
          const [p, action] = legal(s);
          expect(engine.validateAction(s, p, action, ctx())).toEqual({ ok: true });
          const next = engine.applyAction(s, p, action, ctx());
          expect(JSON.stringify(s)).toBe(before); // neither call mutated the input
          expect(JSON.stringify(next)).not.toBe(before);
        });
      }

      it('a mid-game leave never dead-locks', () => {
        const n = Math.max(engine.meta.minPlayers, 3);
        let s = engine.createInitialState({ playerIds: ids(n), settings: {} }, ctx(1_000, 5));
        s = engine.applyAction(s, ...legal(s), ctx());
        if (!engine.onPlayerLeave) {
          expect(code).toBe('truthdare'); // no turns: the DO's forfeit rule is enough
          return;
        }
        // whoever is to act leaves
        const actor = legal(s)[0];
        s = engine.onPlayerLeave(s, actor, ctx(2_000));
        if (engine.checkOutcome(s)) return;
        const [p, action] = legal(s);
        expect(p).not.toBe(actor);
        expect(engine.validateAction(s, p, action, ctx())).toEqual({ ok: true });
      });
    });
  }

  it('flightchess / numberbomb: two players, one leaves, the other wins', () => {
    for (const engine of [gn_flightchess, gn_numberbomb] as GameEngine<GnState>[]) {
      const s = engine.onPlayerLeave!(engine.createInitialState({ playerIds: ['a', 'b'], settings: {} }, ctx()), 'a', ctx());
      expect(engine.checkOutcome(s)).toMatchObject({ status: 'WIN', winnerIds: ['b'] });
    }
  });

  it('undercover deals Vietnamese words and maps the winning side', () => {
    const s = gn_undercover.createInitialState({ playerIds: ids(5), settings: {} }, ctx(1_000, 9));
    expect(`${s.gn.civWord} ${s.gn.ucWord}`).not.toMatch(/[一-鿿]/);
    expect(s.gn.civWord).not.toBe(s.gn.ucWord);
    const view = gn_undercover.getPrivateState(s, 'p0') as { view: G };
    expect(view.view.ucWord).toBeNull(); // hidden while playing
    // Voting out every undercover ends with the civilians winning
    let t = s;
    for (const seat of (t.gn.roles as string[]).flatMap((r, i) => (r === 'undercover' ? [i] : []))) t = gn_undercover.onPlayerLeave!(t, `p${seat}`, ctx());
    const civ = ids(5).filter((_, i) => t.gn.roles[i] === 'civilian');
    expect(gn_undercover.checkOutcome(t)).toMatchObject({ status: 'WIN', winnerIds: civ });
  });

  it('undercover: the last voter leaving resolves the vote', () => {
    let s = gn_undercover.createInitialState({ playerIds: ids(6), settings: {} }, ctx(1_000, 4));
    while (s.gn.phase === 'speech') s = gn_undercover.applyAction(s, ...CASES.undercover!.legal(s), ctx());
    expect(s.gn.phase).toBe('vote');
    const civ = (s.gn.roles as string[]).indexOf('civilian');
    for (let i = 0; i < 6; i++) if (i !== civ) s = gn_undercover.applyAction(s, `p${i}`, { type: 'vote', target: null }, ctx());
    s = gn_undercover.onPlayerLeave!(s, `p${civ}`, ctx());
    expect(s.gn.phase).toBe('speech');
    expect(s.gn.round).toBe(2);
  });

  it('undercover word list is Vietnamese', async () => {
    const { getWordList } = (await import('./vendor/undercover-words.cjs')) as unknown as G;
    const list = getWordList('vi') as { a: string; b: string }[];
    expect(list.length).toBeGreaterThanOrEqual(80);
    expect(list.filter((p) => VI.test(p.a + p.b)).length).toBeGreaterThan(list.length / 2);
  });

  it('truthdare cards are Vietnamese', () => {
    let s = gn_truthdare.createInitialState({ playerIds: ids(3), settings: {} }, ctx());
    const all = Object.values(s.gn.decks as Record<string, { truth: string[]; dare: string[] }>);
    expect(all.flatMap((d) => d.truth).length).toBeGreaterThanOrEqual(60);
    expect(all.flatMap((d) => d.dare).length).toBeGreaterThanOrEqual(60);
    for (const kind of ['truth', 'dare']) {
      s = gn_truthdare.applyAction(s, 'p1', { action: 'draw', kind }, ctx());
      expect(s.gn.currentCard.text).toMatch(VI);
      expect(s.gn.currentCard.deckName).not.toMatch(/[一-鿿]/);
    }
  });

  it('sudoku: a wrong digit costs a life (not rolled back)', () => {
    const s = gn_sudoku.createInitialState({ playerIds: ['a', 'b'], settings: {} }, ctx());
    const [, good] = CASES.sudoku!.legal(s) as [string, { row: number; col: number; val: number }];
    const wrong = { ...good, val: (good.val % 9) + 1 };
    expect(gn_sudoku.validateAction(s, 'a', wrong, ctx())).toEqual({ ok: true });
    expect(gn_sudoku.applyAction(s, 'a', wrong, ctx()).gn.lives).toEqual([2, 3]);
  });

  it('twentyfour: solving ends the round, next_round moves on, the most rounds wins', () => {
    let s = gn_twentyfour.createInitialState({ playerIds: ['a', 'b'], settings: {} }, ctx());
    expect(gn_twentyfour.validateAction(s, 'a', { type: 'next_round' }, ctx())).toMatchObject({ ok: false, code: 'tf_round_not_over' });
    for (let round = 1; round <= 5; round++) {
      const [, move] = CASES.twentyfour!.legal(s);
      s = gn_twentyfour.applyAction(s, 'b', move, ctx());
      expect(s.gn.phase).toBe('round_end');
      s = gn_twentyfour.applyAction(s, 'a', { type: 'next_round' }, ctx());
    }
    expect(gn_twentyfour.checkOutcome(s)).toMatchObject({ status: 'WIN', winnerIds: ['b'] });
  });
});
