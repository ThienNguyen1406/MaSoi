import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanChat, SEAT_COUNTS, CHAT_MAX } from '../src/api/room.js';

test('cleanChat trims, collapses whitespace and rejects empty / long / non-string', () => {
  assert.equal(cleanChat('  xin   chào \n bạn '), 'xin chào bạn');
  for (const bad of ['', '   ', 5, null, 'x'.repeat(CHAT_MAX + 1)]) assert.throws(() => cleanChat(bad), (e) => e.status === 400);
  assert.equal(cleanChat('x'.repeat(CHAT_MAX)).length, CHAT_MAX);
});

test('seat counts offered to the GM', () => assert.deepEqual(SEAT_COUNTS, [20, 30, 40, 50]));
