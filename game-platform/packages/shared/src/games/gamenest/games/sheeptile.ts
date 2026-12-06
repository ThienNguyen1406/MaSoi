import * as mod from '../vendor/sheeptile.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const m = mod as unknown as GameNestModule & { removePlayer(gn: Record<string, any>, seat: number): void };

export const gn_sheeptile = fromGameNest(m, {
  code: 'sheeptile',
  name: 'Ghép ba',
  onLeave: (gn, seat) => m.removePlayer(gn, seat),
});
