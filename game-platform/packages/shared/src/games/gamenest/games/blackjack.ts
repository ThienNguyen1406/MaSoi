import * as mod from '../vendor/blackjack.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';
import type { GameOutcome } from '../../../engine';

const m = mod as unknown as GameNestModule & { onLeave(gn: Record<string, any>, seat: number): void };

/** Match over (`winner` set): the seats still at the table with the most chips win (ties share); chips are virtual. */
function outcome(gn: Record<string, any>, players: string[]): GameOutcome | null {
  if (gn.winner === null || gn.winner === undefined) return null;
  const left: boolean[] = gn._left ?? [];
  const chips = (i: number): number => gn.chips?.[i] ?? 0;
  const scores = Object.fromEntries(players.map((p, i) => [p, chips(i)]));
  const seats = players.map((_, i) => i).filter((i) => !left[i]);
  if (!seats.length) return { status: 'DRAW', winnerIds: [], scores, reason: 'game_end' };
  const best = Math.max(...seats.map(chips));
  return { status: 'WIN', winnerIds: seats.filter((i) => chips(i) === best).map((i) => players[i]!), scores, reason: 'game_end' };
}

export const gn_blackjack = fromGameNest(m, {
  code: 'blackjack',
  name: 'Xì dách',
  outcome,
  onLeave: m.onLeave,
});
