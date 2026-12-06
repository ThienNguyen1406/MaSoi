import * as raw from '../vendor/suikabattle.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const source = raw as unknown as GameNestModule;
const mod: GameNestModule = {
  ...source,
  // Each player sees only their own upcoming fruit. Opponents' physics remains client-local.
  playerView(state, seat) {
    return {
      ...state,
      current: state.current.map((fruit: unknown, i: number) => i === seat ? fruit : null),
      next: state.next.map((fruit: unknown, i: number) => i === seat ? fruit : null),
    };
  },
};

export const gn_suikabattle = fromGameNest(mod, {
  code: 'suikabattle', name: 'Dưa hấu đối kháng', minPlayers: 1, maxPlayers: 4,
});
