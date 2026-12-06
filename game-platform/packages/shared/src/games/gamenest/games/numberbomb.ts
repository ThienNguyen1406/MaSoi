import * as mod from '../vendor/numberbomb.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const m = mod as unknown as GameNestModule & { removePlayer(gn: Record<string, any>, seat: number): void };

export const gn_numberbomb = fromGameNest(m, {
  code: 'numberbomb',
  name: 'Bom số',
  onLeave: (gn, seat) => m.removePlayer(gn, seat),
});
