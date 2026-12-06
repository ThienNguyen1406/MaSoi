import * as mod from '../vendor/texas.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const m = mod as unknown as GameNestModule & { onLeave(gn: Record<string, any>, seat: number): void };

// The match is a whole session of hands; the module sets `winner` only when one seat holds every chip.
export const gn_texas = fromGameNest(m, {
  code: 'texas',
  name: 'Poker Texas',
  onLeave: m.onLeave,
});
