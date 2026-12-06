import { test } from 'node:test';
import assert from 'node:assert/strict';

test('assistAllowed: Game tab routes only', async () => {
  const { assistAllowed } = await import('../src/api/gm.js');
  // Game tab
  for (const [m, p] of [
    ['GET', '/api/gm/sessions/current'], ['POST', '/api/gm/sessions/12/start'], ['POST', '/api/gm/sessions/12/end'],
    ['POST', '/api/gm/sessions/12/members/7/life'], ['DELETE', '/api/gm/sessions/12/members/7'], ['PUT', '/api/gm/sessions/12/couple'],
    ['POST', '/api/gm/requests/3/approve'], ['GET', '/api/gm/roles'], ['POST', '/api/gm/sessions'], ['GET', '/api/gm/players'],
  ]) assert.ok(assistAllowed(m, p), `${m} ${p}`);
  // other tabs and destructive history actions
  for (const [m, p] of [
    ['DELETE', '/api/gm/sessions/12'], ['PUT', '/api/gm/sessions/12/result'], ['PUT', '/api/gm/players/7'], ['DELETE', '/api/gm/players/7'],
    ['POST', '/api/gm/roles'], ['PUT', '/api/gm/roles/4'], ['POST', '/api/gm/roles/import'], ['POST', '/api/gm/players/import'],
    ['GET', '/api/gm/dashboard'], ['PUT', '/api/gm/howto'], ['POST', '/api/gm/howto'],
    ['GET', '/api/gm/sessions/12/start'], ['POST', '/api/gm/sessions/x/start'], ['POST', '/api/gm/sessions/12/start/extra'],
  ]) assert.ok(!assistAllowed(m, p), `${m} ${p} must be blocked`);
});

test('hashPassword / verifyPassword: PBKDF2, salted, rejects wrong or malformed', async () => {
  const { hashPassword, verifyPassword } = await import('../src/auth.js');
  const h = await hashPassword('masoi-123');
  assert.match(h, /^pbkdf2\$100000\$[\w-]+\$[\w-]+$/);
  assert.notEqual(h, await hashPassword('masoi-123')); // random salt
  assert.equal(await verifyPassword('masoi-123', h), true);
  assert.equal(await verifyPassword('masoi-124', h), false);
  for (const bad of ['', 'plain', 'pbkdf2$x$y$z', null]) assert.equal(await verifyPassword('masoi-123', bad), false);
});
