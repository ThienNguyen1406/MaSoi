import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLookup } from '../src/api/public.js';

test('parseLookup: emoji, emoji#n, emoji + name, name only', () => {
  assert.deepEqual(parseLookup(' 🐺 '), { emoji: '🐺', suffix: 0, name: '' });
  assert.deepEqual(parseLookup('🐺#2'), { emoji: '🐺', suffix: 2, name: '' });
  assert.deepEqual(parseLookup('🐺 Minh'), { emoji: '🐺', suffix: 0, name: 'Minh' });
  assert.deepEqual(parseLookup('🐺Minh'), { emoji: '🐺', suffix: 0, name: 'Minh' });
  assert.deepEqual(parseLookup('👾#2 Bot 02'), { emoji: '👾', suffix: 2, name: 'Bot 02' });
  assert.deepEqual(parseLookup('🧛‍♂️ An'), { emoji: '🧛‍♂️', suffix: 0, name: 'An' }); // ZWJ sequence stays whole
  assert.deepEqual(parseLookup('❔ A Long'), { emoji: '❔', suffix: 0, name: 'A Long' }); // Sheet players without emoji
  assert.deepEqual(parseLookup('Minh'), { emoji: '', suffix: 0, name: 'Minh' });
});
