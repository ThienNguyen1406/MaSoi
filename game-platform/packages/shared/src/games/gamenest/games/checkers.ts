import * as mod from '../vendor/checkers.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';
import { twoPlayerForfeit } from './connect4';

export const gn_checkers = fromGameNest(mod as unknown as GameNestModule, { code: 'checkers', name: 'Cờ đam', ...twoPlayerForfeit });
