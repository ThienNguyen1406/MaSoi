import * as mod from '../vendor/davinci.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

export const gn_davinci = fromGameNest(mod as unknown as GameNestModule, {
  code: 'davinci', name: 'Mật mã Da Vinci', minPlayers: 2, maxPlayers: 4,
});
