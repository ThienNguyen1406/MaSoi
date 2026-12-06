import { describe, expect, it } from 'vitest';
import { signTicket, verifyTicket } from './ticket';

describe('join ticket', () => {
  const base = { sub: 'u1', room: 'r1', name: 'An', role: 'player' as const };
  it('round-trips and binds to room', async () => {
    const t = await signTicket('s', base);
    expect((await verifyTicket('s', t, 'r1'))?.sub).toBe('u1');
    expect(await verifyTicket('s', t, 'r2')).toBeNull();
    expect(await verifyTicket('other', t, 'r1')).toBeNull();
  });
  it('expires', async () => {
    const t = await signTicket('s', base, 0);
    expect(await verifyTicket('s', t, 'r1', 120_000)).toBeNull();
  });
  it('rejects tampering', async () => {
    const t = await signTicket('s', base);
    expect(await verifyTicket('s', 'x' + t, 'r1')).toBeNull();
  });
});
