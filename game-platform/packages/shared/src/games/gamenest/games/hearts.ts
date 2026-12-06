import * as mod from '../vendor/hearts.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';
import type { GameOutcome } from '../../../engine';

const m = mod as unknown as GameNestModule & { onLeave(gn: Record<string, any>, seat: number): void };

/** Match over: the lowest total among seats still at the table wins (a seat that left was auto-played). */
function outcome(gn: Record<string, any>, players: string[]): GameOutcome | null {
  if (gn.winner === null || gn.winner === undefined) return null;
  const left: boolean[] = gn._left ?? [];
  const score = (i: number): number => gn.scores?.[i] ?? 0;
  const scores = Object.fromEntries(players.map((p, i) => [p, score(i)]));
  const seats = players.map((_, i) => i).filter((i) => !left[i]);
  if (!seats.length) return { status: 'DRAW', winnerIds: [], scores, reason: 'game_end' };
  if (seats.length === 1) return { status: 'WIN', winnerIds: [players[seats[0]!]!], scores, reason: 'opponent_left' };
  const best = Math.min(...seats.map(score));
  return { status: 'WIN', winnerIds: seats.filter((i) => score(i) === best).map((i) => players[i]!), scores, reason: 'game_end' };
}

export const gn_hearts = fromGameNest(m, {
  code: 'hearts',
  name: 'Né cơ (Hearts)',
  outcome,
  onLeave: m.onLeave,
});
