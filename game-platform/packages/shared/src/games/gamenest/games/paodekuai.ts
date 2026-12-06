import * as mod from '../vendor/paodekuai.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

export const gn_paodekuai = fromGameNest(mod as unknown as GameNestModule, {
  code: 'paodekuai', name: 'Chặt nhanh', minPlayers: 2, maxPlayers: 3,
});
