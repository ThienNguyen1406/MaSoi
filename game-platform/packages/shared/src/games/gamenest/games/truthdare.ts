import * as mod from '../vendor/truthdare.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

export const gn_truthdare = fromGameNest(mod as unknown as GameNestModule, { code: 'truthdare', name: 'Thật hay thách' });
