import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionNameFor, vnDayStart } from '../src/game.js';

test('session name uses the Vietnam (UTC+7) day and game number', () => {
  const t = Date.UTC(2026, 10, 23, 15, 0); // 22:00 in Vietnam, 23/11
  assert.equal(sessionNameFor(t, 0), 'Ngày 23/11/2026 – Game 1');
  assert.equal(sessionNameFor(t, 2), 'Ngày 23/11/2026 – Game 3');
  // 18:30 UTC = 01:30 next day in Vietnam → already 24/11
  assert.equal(sessionNameFor(Date.UTC(2026, 10, 23, 18, 30), 0), 'Ngày 24/11/2026 – Game 1');
  // Vietnam day 23/11 starts at 22/11 17:00 UTC
  assert.equal(vnDayStart(t), Date.UTC(2026, 10, 22, 17, 0));
  assert.equal(vnDayStart(Date.UTC(2026, 10, 22, 16, 59)), Date.UTC(2026, 10, 21, 17, 0));
});
