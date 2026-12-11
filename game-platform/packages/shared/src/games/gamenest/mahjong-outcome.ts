import type { GameOutcome } from '../../engine';
import { defaultOutcome, seatScoresFromGn } from './adapter';

/** Persist fan / cumulative points when a mahjong table ends. */
export function mahjongOutcome(gn: Record<string, any>, players: string[]): GameOutcome | null {
  const base = defaultOutcome(gn, players);
  if (!base || base.scores) return base;
  const fromGn = seatScoresFromGn(gn, players);
  if (fromGn && Object.values(fromGn).some((v) => v !== 0)) return { ...base, scores: fromGn };
  if (gn.winner === -1) return { ...base, scores: Object.fromEntries(players.map((p) => [p, 0])) };
  if (typeof gn.winner === 'number' && gn.winner >= 0 && gn.winner < players.length) {
    const fan = Number(gn.winInfo?.fan) || 0;
    if (!fan) return base;
    const from = gn.winInfo?.from;
    const scores = Object.fromEntries(
      players.map((p, i) => {
        if (i === gn.winner) return [p, fan];
        if (typeof from === 'number' && from >= 0 && i === from) return [p, -fan];
        return [p, 0];
      }),
    );
    return { ...base, scores };
  }
  return base;
}