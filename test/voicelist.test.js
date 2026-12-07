import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderParticipants, statusOf, retryable } from '../public/js/voicelist.js';

const P = (o) => ({ name: 'A', kind: 'player', connected: true, canPublish: true, selfMuted: false, publishing: true, ...o });

test('orderParticipants: GM, assistant, speakers, listen-only, offline last', () => {
  const out = orderParticipants([
    P({ name: 'Z', connected: false }), P({ name: 'M', canPublish: false }), P({ name: 'B' }),
    P({ name: 'Q', kind: 'assist' }), P({ name: 'G', kind: 'gm' }),
  ]).map((p) => p.name);
  assert.deepEqual(out, ['G', 'Q', 'B', 'M', 'Z']);
});

test('statusOf', () => {
  assert.deepEqual(statusOf(P({ connected: false })), ['Mất kết nối', 'warn']);
  assert.deepEqual(statusOf(P({ canPublish: false })), ['Chỉ nghe', 'muted']);
  assert.deepEqual(statusOf(P({ selfMuted: true })), ['Tắt mic', 'muted']);
  assert.deepEqual(statusOf(P({ publishing: false })), ['Đang kết nối mic…', 'muted']);
  assert.deepEqual(statusOf(P()), ['Mic bật', 'ok']);
});

test('retryable: busy / provider trouble / network yes, rule refusals no', () => {
  assert.equal(retryable({ code: 'VOICE_BUSY', status: 409 }), true);
  assert.equal(retryable({ status: 503 }), true);
  assert.equal(retryable(new Error('net')), true);
  assert.equal(retryable({ code: 'VOICE_FORBIDDEN', status: 403 }), false);
});

import { seatLabel, seatCountsFor } from '../public/js/roomlist.js';

test('seatLabel cuts long names', () => {
  assert.equal(seatLabel('Mei'), 'Mei');
  assert.equal(seatLabel('Nguyễn Văn Thiên Ân', 9), 'Nguyễn V…');
});

test('seatCountsFor: cannot shrink below the highest taken seat', () => {
  assert.deepEqual(seatCountsFor([{ seat: 1 }, { seat: 27 }]), [[20, false], [30, true], [40, true], [50, true]]);
  assert.deepEqual(seatCountsFor([{ seat: 1 }]).map((x) => x[1]), [true, true, true, true]);
});
