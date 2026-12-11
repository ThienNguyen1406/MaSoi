import * as mod from '../vendor/exploding-kittens.cjs';
import { defaultOutcome, fromGameNest, type GameNestModule } from '../adapter';
import type { GameOutcome } from '../../../engine';

function outcome(gn: Record<string, any>, players: string[]): GameOutcome | null {
  const base = defaultOutcome(gn, players);
  if (!base || base.scores) return base;
  if (typeof gn.winner !== 'number' || gn.winner < 0 || gn.winner >= players.length) return base;
  const scores = Object.fromEntries(players.map((p, i) => [p, i === gn.winner ? 1 : 0]));
  return { ...base, scores };
}

export const gn_exploding_kittens = fromGameNest(mod as unknown as GameNestModule, {
  code: 'exploding-kittens', name: 'Mèo nổ', minPlayers: 2, maxPlayers: 6,
  outcome,
});
