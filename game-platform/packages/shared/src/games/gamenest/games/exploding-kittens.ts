import * as mod from '../vendor/exploding-kittens.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

export const gn_exploding_kittens = fromGameNest(mod as unknown as GameNestModule, {
  code: 'exploding-kittens', name: 'Mèo nổ', minPlayers: 2, maxPlayers: 6,
});
