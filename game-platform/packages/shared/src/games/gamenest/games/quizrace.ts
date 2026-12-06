import * as mod from '../vendor/quizrace.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

export const gn_quizrace = fromGameNest(mod as unknown as GameNestModule, {
  code: 'quizrace', name: 'Đua đố vui', minPlayers: 1, maxPlayers: 8,
});
