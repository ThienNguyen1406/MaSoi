import * as mod from '../vendor/battleship.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';
import { twoPlayerForfeit } from './connect4';

export const gn_battleship = fromGameNest(mod as unknown as GameNestModule, {
  code: 'battleship',
  name: 'Bắn tàu',
  ...twoPlayerForfeit,
  onLeave(gn, seat) {
    twoPlayerForfeit.onLeave!(gn, seat);
    gn.phase = 'over'; // the renderer shows the result banner only in this phase
  },
});
