import * as mod from '../vendor/reversi.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';
import { twoPlayerForfeit } from './connect4';

export const gn_reversi = fromGameNest(mod as unknown as GameNestModule, { code: 'reversi', name: 'Cờ lật', ...twoPlayerForfeit });
