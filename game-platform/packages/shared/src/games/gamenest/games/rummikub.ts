import * as mod from '../vendor/rummikub.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

export const gn_rummikub = fromGameNest(mod as unknown as GameNestModule, {
  code: 'rummikub', name: 'Rummikub', minPlayers: 2, maxPlayers: 4,
});
