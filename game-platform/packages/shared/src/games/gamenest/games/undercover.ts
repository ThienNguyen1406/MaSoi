import * as mod from '../vendor/undercover.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const m = mod as unknown as GameNestModule & { removePlayer(gn: Record<string, any>, seat: number): void };

// winner -2: civilians win, -3: undercover (+ blank) side wins.
export const gn_undercover = fromGameNest(m, {
  code: 'undercover',
  name: 'Ai là gián điệp',
  outcome(gn, players) {
    if (gn.winner === null || gn.winner === undefined) return null;
    const side = gn.winner === -2 ? ['civilian'] : ['undercover', 'blank'];
    const winnerIds = players.filter((_, i) => side.includes(gn.roles[i]));
    return winnerIds.length ? { status: 'WIN', winnerIds, reason: 'game_end' } : { status: 'DRAW', winnerIds: [], reason: 'game_end' };
  },
  onLeave: (gn, seat) => m.removePlayer(gn, seat),
});
