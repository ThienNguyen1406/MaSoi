import * as mod from '../vendor/liarsbar.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const m = mod as unknown as GameNestModule & { onLeave(gn: Record<string, any>, seat: number): void };

export const gn_liarsbar = fromGameNest(m, {
  code: 'liarsbar',
  name: 'Bài lừa',
  onLeave: m.onLeave,
});
