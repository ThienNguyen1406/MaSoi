import { describe, expect, it } from 'vitest';
import { seededRng } from '../rng';
import { getEngine } from './index';

/** Whole matches driven only by turn timeouts (the engines' own auto-play): each must end without throwing. */
describe('native games: full matches on timeouts', () => {
  for (const code of ['tienlen', 'flightchess', 'uno', 'domino']) {
    it(code, () => {
      const e = getEngine(code)!;
      for (const n of [e.meta.minPlayers, e.meta.maxPlayers]) {
        for (let seed = 1; seed <= 3; seed++) {
          const rng = seededRng(seed);
          const playerIds = Array.from({ length: n }, (_, i) => `p${i}`);
          let now = 1_000;
          let s = e.createInitialState({ playerIds, settings: e.parseSettings(code === 'flightchess' ? {} : { turnSeconds: 30 }, n) }, { now, rng });
          let i = 0;
          for (; i < 5_000 && !e.checkOutcome(s); i++) {
            // UNO's timeout only draws and passes, so nobody would ever go out: play the first playable card.
            const play = code === 'uno' && playerIds.flatMap((p) => ((s as any).hands[p] as string[]).map((cardId) => [p, { type: 'play', cardId, color: 'r', uno: true }] as const))
              .find(([p, a]) => e.validateAction(s, p, a, { now, rng }).ok);
            if (play) { s = e.applyAction(s, play[0], play[1], { now, rng }); continue; }
            const d = e.nextDeadline?.(s);
            expect(d, `${code} ${n}p seed ${seed}: no clock at step ${i}`).toBeTypeOf('number');
            now = Math.max(now + 1, d!);
            s = e.onTimeout!(s, { now, rng });
          }
          expect(e.checkOutcome(s), `${code} ${n}p seed ${seed} after ${i} timeouts`).not.toBeNull();
        }
      }
    });
  }
});
