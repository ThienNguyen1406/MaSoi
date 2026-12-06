import * as mod from '../vendor/twentyfour.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const m = mod as unknown as GameNestModule & { removePlayer(gn: Record<string, any>, seat: number): void };

export const gn_twentyfour = fromGameNest(m, {
  code: 'twentyfour',
  name: 'Tính 24',
  maxPlayers: 10,
  onLeave: (gn, seat) => m.removePlayer(gn, seat),
});
