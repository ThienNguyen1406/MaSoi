import * as mod from '../vendor/go9.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';
import { twoPlayerForfeit } from './connect4';

export const gn_go9 = fromGameNest(mod as unknown as GameNestModule, { code: 'go9', name: 'Cờ vây 9x9', ...twoPlayerForfeit });
