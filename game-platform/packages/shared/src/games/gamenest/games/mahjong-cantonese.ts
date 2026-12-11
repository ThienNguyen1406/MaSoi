import * as mod from '../vendor/mahjong-cantonese.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';
import { mahjongOutcome } from '../mahjong-outcome';

export const gn_mahjong_cantonese = fromGameNest(mod as unknown as GameNestModule, {
  code: 'mahjong-cantonese', name: 'Mạt chược Quảng Đông', minPlayers: 2, maxPlayers: 4,
  outcome: mahjongOutcome,
});
