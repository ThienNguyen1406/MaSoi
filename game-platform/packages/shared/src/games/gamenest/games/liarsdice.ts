import * as mod from '../vendor/liarsdice.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const m = mod as unknown as GameNestModule & { onLeave(gn: Record<string, any>, seat: number): void };

export const gn_liarsdice = fromGameNest(m, {
  code: 'liarsdice',
  name: 'Xúc xắc nói dối',
  onLeave: m.onLeave,
});
