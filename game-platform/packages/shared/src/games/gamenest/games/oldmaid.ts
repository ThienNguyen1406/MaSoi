import * as mod from '../vendor/oldmaid.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

export const gn_oldmaid = fromGameNest(mod as unknown as GameNestModule, {
  code: 'oldmaid', name: 'Bài con mụ già', minPlayers: 2, maxPlayers: 6,
});
