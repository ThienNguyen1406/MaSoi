import * as mod from '../vendor/sudoku.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const m = mod as unknown as GameNestModule & { removePlayer(gn: Record<string, any>, seat: number): void };

export const gn_sudoku = fromGameNest(m, {
  code: 'sudoku',
  name: 'Sudoku',
  onLeave: (gn, seat) => m.removePlayer(gn, seat),
});
