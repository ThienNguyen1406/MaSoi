import * as mod from '../vendor/mahjong-sichuan.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';
import { mahjongOutcome } from '../mahjong-outcome';

export const gn_mahjong_sichuan = fromGameNest(mod as unknown as GameNestModule, {
  code: 'mahjong-sichuan', name: 'Mạt chược Tứ Xuyên', minPlayers: 2, maxPlayers: 4,
  outcome: mahjongOutcome,
});
