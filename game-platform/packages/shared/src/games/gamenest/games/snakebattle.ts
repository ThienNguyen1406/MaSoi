import * as raw from '../vendor/snakebattle.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

type SnakeBattle = GameNestModule & { tickMs: number; tick(state: Record<string, any>): boolean | void };
const source = raw as unknown as SnakeBattle;

// The upstream game advances itself on a 120 ms clock. Use the engine's durable alarm hook
// so every player receives the same authoritative movement and random food positions.
const mod: GameNestModule = {
  ...source,
  initGame(state, playerCount) {
    source.initGame?.(state, playerCount);
    state.nextTickAt = Date.now() + source.tickMs;
  },
  getPhaseDeadline(state) {
    return state.winner === null ? Number(state.nextTickAt) || 0 : 0;
  },
  onTimeout(state) {
    source.tick(state);
    state.nextTickAt = state.winner === null ? Date.now() + source.tickMs : 0;
  },
  playerView(state) {
    const { nextTickAt: _nextTickAt, ...view } = state;
    return view;
  },
};

export const gn_snakebattle = fromGameNest(mod, {
  code: 'snakebattle', name: 'Rắn săn mồi đối kháng', minPlayers: 2, maxPlayers: 6,
});
