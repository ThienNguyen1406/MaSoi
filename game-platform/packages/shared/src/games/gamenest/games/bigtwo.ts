import * as mod from '../vendor/bigtwo.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const m = mod as unknown as GameNestModule & { onLeave(gn: Record<string, any>, seat: number): void };

export const gn_bigtwo = fromGameNest(m, {
  code: 'bigtwo',
  name: 'Big Two',
  onLeave: m.onLeave,
});
