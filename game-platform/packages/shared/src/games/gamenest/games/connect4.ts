import * as mod from '../vendor/connect4.cjs';
import { defaultOutcome, fromGameNest, type GameNestOptions, type GameNestModule } from '../adapter';

/**
 * Shared by the 2-player board games (none of the modules handle a leaver): the leaver forfeits,
 * the opponent wins, and the outcome reason is 'forfeit' instead of 'game_end'.
 */
export const twoPlayerForfeit: Pick<GameNestOptions, 'onLeave' | 'outcome'> = {
  onLeave(gn, seat) {
    gn.winner = 1 - seat;
    gn._forfeit = seat;
  },
  outcome(gn, players) {
    const o = defaultOutcome(gn, players);
    return o && typeof gn._forfeit === 'number' ? { ...o, reason: 'forfeit' } : o;
  },
};

export const gn_connect4 = fromGameNest(mod as unknown as GameNestModule, { code: 'connect4', name: 'Nối 4', ...twoPlayerForfeit });
