import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@gp/shared';
import { applyMessage, type RoomSocketState } from './room-socket';

const s0 = { status: 'open', room: null, you: null, matchId: 'm1', publicState: { a: 1 }, privateState: null, deadline: null,
  clockOffset: 0, chat: [], outcome: null, lastError: null, fatal: null } as unknown as RoomSocketState;
const msg = (type: string, serverTime: number, payload: unknown = {}) =>
  ({ v: 1, roomId: 'r', stateVersion: 1, serverTime, type, payload }) as unknown as ServerMessage;

describe('applyMessage', () => {
  it('returns the same state for a no-op message with clock jitter, so the board is not re-rendered', () => {
    expect(applyMessage(s0, msg('game.action_accepted', 1_000_120), { v: 0 }, 1_000_000)).toBe(s0);
  });
  it('still picks up a real clock offset', () => {
    expect(applyMessage(s0, msg('game.action_accepted', 1_005_000), { v: 0 }, 1_000_000).clockOffset).toBe(5000);
  });
  it('keeps the offset on a state message when only jitter changed', () => {
    const next = applyMessage(s0, msg('game.private_state', 1_000_080, { matchId: 'm1', state: { b: 2 } }), { v: 0 }, 1_000_000);
    expect(next.clockOffset).toBe(0);
    expect(next.publicState).toBe(s0.publicState);
  });
  it('clears outcome when rematching to WAITING or starting a new matchId', () => {
    const finished = { ...s0, outcome: { status: 'WIN', winnerIds: ['u1'], matchId: 'm1' } } as unknown as RoomSocketState;
    const waiting = applyMessage(finished, msg('room.updated', 1_000_100, { room: { status: 'WAITING', matchId: null } }), { v: 0 }, 1_000_000);
    expect(waiting.outcome).toBeNull();
    const instant = applyMessage(finished, msg('room.updated', 1_000_100, { room: { status: 'PLAYING', matchId: 'm2' } }), { v: 0 }, 1_000_000);
    expect(instant.outcome).toBeNull();
    expect(instant.matchId).toBe('m2');
  });
});
