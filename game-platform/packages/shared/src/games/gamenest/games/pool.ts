import * as raw from '../vendor/pool.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const source = raw as unknown as GameNestModule;
// Ball positions, shot frames, scores, and turn state are all visible at the table.
const mod: GameNestModule = { ...source, playerView: (state) => state };

export const gn_pool = fromGameNest(mod, {
  code: 'pool', name: 'Bi-a', minPlayers: 2, maxPlayers: 2,
});
