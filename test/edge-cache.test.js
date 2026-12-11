import test from 'node:test';
import assert from 'node:assert/strict';
import { edgeCacheable } from '../src/edge-cache.js';

test('edgeCacheable: chỉ GET công khai / dashboard', () => {
  assert.equal(edgeCacheable('GET', '/api/board'), true);
  assert.equal(edgeCacheable('GET', '/api/gm/roles'), false);
  assert.equal(edgeCacheable('POST', '/api/board'), false);
});