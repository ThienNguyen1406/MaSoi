import test from 'node:test';
import assert from 'node:assert/strict';
import { withCouple } from '../src/game.js';

test('withCouple: a winning couple member brings the partner along', () => {
  assert.deepEqual(withCouple([5], [5, 9]), [5, 9]);
  assert.deepEqual(withCouple([9, 1], [5, 9]), [9, 1, 5]);
  assert.deepEqual(withCouple([5, 9], [5, 9]), [5, 9]); // no duplicates
});

test('withCouple: no change without a full couple or without a couple winner', () => {
  assert.deepEqual(withCouple([1, 2], [5, 9]), [1, 2]);
  assert.deepEqual(withCouple([5], []), [5]);
  assert.deepEqual(withCouple([5], [5]), [5]); // a half couple (one member left) is ignored
  assert.deepEqual(withCouple([], [5, 9]), []);
});
