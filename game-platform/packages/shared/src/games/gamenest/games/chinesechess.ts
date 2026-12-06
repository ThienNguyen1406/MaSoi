import * as mod from '../vendor/chinesechess.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';
import { twoPlayerForfeit } from './connect4';

export const gn_chinesechess = fromGameNest(mod as unknown as GameNestModule, { code: 'chinesechess', name: 'Cờ tướng', ...twoPlayerForfeit });
