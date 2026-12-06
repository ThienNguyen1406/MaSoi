import * as mod from '../vendor/2048.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const m = mod as unknown as GameNestModule & { removePlayer(gn: Record<string, any>, seat: number): void };

export const gn_game2048 = fromGameNest(m, {
  code: 'game2048',
  name: '2048',
  onLeave: (gn, seat) => m.removePlayer(gn, seat),
});
