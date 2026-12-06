import * as mod from '../vendor/doudizhu.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

export const gn_doudizhu = fromGameNest(mod as unknown as GameNestModule, {
  code: 'doudizhu', name: 'Đấu địa chủ', minPlayers: 3, maxPlayers: 3,
});
