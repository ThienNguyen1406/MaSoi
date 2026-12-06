import * as mod from '../vendor/minesweeper.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const m = mod as unknown as GameNestModule & { removePlayer(gn: Record<string, any>, seat: number): void };

export const gn_minesweeper = fromGameNest(m, {
  code: 'minesweeper',
  name: 'Dò mìn',
  onLeave: (gn, seat) => m.removePlayer(gn, seat),
});
