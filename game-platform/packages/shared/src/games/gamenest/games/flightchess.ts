import * as mod from '../vendor/flightchess.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const m = mod as unknown as GameNestModule & { removePlayer(gn: Record<string, any>, seat: number): void };

export const gn_flightchess = fromGameNest(m, {
  code: 'flightchess',
  name: 'Cờ cá ngựa',
  onLeave: (gn, seat) => m.removePlayer(gn, seat),
});
