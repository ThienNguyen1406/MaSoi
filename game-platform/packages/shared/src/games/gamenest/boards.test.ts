import { describe, expect, it } from 'vitest';
import { seededRng } from '../../rng';
import type { GameEngine } from '../../engine';
import { gn_chinesechess } from './games/chinesechess';
import { gn_go9 } from './games/go9';
import { gn_checkers } from './games/checkers';
import { gn_reversi } from './games/reversi';
import { gn_connect4 } from './games/connect4';
import { gn_battleship } from './games/battleship';

const ctx = () => ({ now: 1_000, rng: seededRng(1) });
const start = (e: GameEngine) => e.createInitialState({ playerIds: ['a', 'b'], settings: {} }, ctx());

// [engine, a legal first move for seat 0, an illegal one, its error key]
const CASES: [string, GameEngine, object, object, string][] = [
  ['chinesechess', gn_chinesechess, { from: { row: 6, col: 0 }, to: { row: 5, col: 0 } }, { from: { row: 6, col: 0 }, to: { row: 4, col: 0 } }, 'xq_illegal_move'],
  ['go9', gn_go9, { row: 4, col: 4 }, { row: 9, col: 0 }, 'go_out_of_bounds'],
  ['checkers', gn_checkers, { from: { row: 5, col: 0 }, to: { row: 4, col: 1 } }, { from: { row: 5, col: 0 }, to: { row: 4, col: 0 } }, 'ck_illegal_move'],
  ['reversi', gn_reversi, { row: 2, col: 3 }, { row: 0, col: 0 }, 'rv_illegal_move'],
  ['connect4', gn_connect4, { col: 3 }, { col: 7 }, 'c4_invalid_column'],
  ['battleship', gn_battleship, { r: 0, c: 0, orientation: 'h', size: 5 }, { r: 0, c: 8, orientation: 'h', size: 5 }, 'bs_invalid_placement'],
];

describe('GameNest board games', () => {
  for (const [code, engine, legal, illegal, key] of CASES) {
    it(`${code}: is a 2-player game, plays a legal move and rejects an illegal one without mutating`, () => {
      expect(engine.meta).toMatchObject({ minPlayers: 2, maxPlayers: 2 });
      const s = start(engine);
      const before = JSON.stringify(s);
      expect(engine.validateAction(s, 'a', illegal, ctx())).toMatchObject({ ok: false, code: key });
      expect(JSON.stringify(s)).toBe(before);
      expect(engine.validateAction(s, 'a', legal, ctx())).toEqual({ ok: true });
      const next = engine.applyAction(s, 'a', legal, ctx());
      expect(JSON.stringify(next)).not.toBe(before);
      expect(JSON.stringify(s)).toBe(before);
      expect(engine.checkOutcome(next)).toBeNull();
    });

    it(`${code}: a leaver forfeits, the opponent wins`, () => {
      const s = engine.applyAction(start(engine), 'a', legal, ctx());
      const after = engine.onPlayerLeave!(s, 'a', ctx());
      expect(engine.checkOutcome(after)).toEqual({ status: 'WIN', winnerIds: ['b'], reason: 'forfeit' });
      expect(engine.checkOutcome(s)).toBeNull(); // the input state is untouched
      expect(engine.validateAction(after, 'b', legal, ctx())).toMatchObject({ ok: false, code: 'GAME_OVER' });
    });
  }

  it('battleship: a finished fleet cannot place extra ships', () => {
    let s = start(gn_battleship);
    [5, 4, 3, 3, 2].forEach((size, r) => {
      s = gn_battleship.applyAction(s, 'a', { r, c: 0, orientation: 'h', size }, ctx());
    });
    expect(gn_battleship.validateAction(s, 'a', { r: 9, c: 0, orientation: 'h' }, ctx())).toMatchObject({ ok: false, code: 'bs_wrong_ship_size' });
  });
});
