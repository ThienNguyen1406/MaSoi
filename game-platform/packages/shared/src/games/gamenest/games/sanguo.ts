import * as mod from '../vendor/sanguo.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

export const gn_sanguo = fromGameNest(mod as unknown as GameNestModule, {
  code: 'sanguo', name: 'Tam Quốc Sát', minPlayers: 4, maxPlayers: 8,
});
