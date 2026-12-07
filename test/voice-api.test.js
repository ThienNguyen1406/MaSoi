import { test } from 'node:test';
import assert from 'node:assert/strict';
import { voiceWho, voiceArgs, routes } from '../src/api/voice.js';

test('voiceWho comes from the cookie role only', () => {
  assert.equal(voiceWho({ r: 'gm' }), 'gm');
  assert.equal(voiceWho({ r: 'assist' }), 'assist');
  assert.equal(voiceWho({ r: 'player', player: { id: 7 } }), 'p:7');
  assert.equal(voiceWho(null), null);
});

test('voiceArgs keeps only known, typed fields (no role/life/permission/sfu session from the client)', () => {
  const a = voiceArgs('publish', { connectionId: 'c', epoch: 2, mid: '0', sdp: 'X', life: 'alive', canPublish: true, sessionId: 's9', role: 'x' });
  assert.deepEqual(a, { connectionId: 'c', epoch: 2, mid: '0', sdp: 'X' });
  assert.equal(voiceArgs('sync', { connectionId: 5, epoch: '1' }).connectionId, undefined);
  assert.equal(voiceArgs('heartbeat', { pubConnected: 'yes' }).pubConnected, false);
});

test('routes forward who + op to the Room and surface its error code; join/leave are audited', async () => {
  const sent = [], audited = [];
  const env = {
    ROOM: { idFromName: () => 'id', get: () => ({ fetch: async (_u, init) => {
      const b = JSON.parse(init.body); sent.push(b);
      return b.op === 'sync' ? new Response(JSON.stringify({ error: 'Đầy', code: 'VOICE_FULL' }), { status: 409 }) : new Response(JSON.stringify({ ok: 1 }));
    } }) },
    DB: { prepare: () => ({ bind: (...a) => ({ run: async () => audited.push(a) }) }) },
  };
  const c = (path, body = {}, auth = { r: 'player', player: { id: 3 } }) => ({ env, auth, body, bg: (p) => p, _r: routes.find((r) => r[1] === path) });
  const run = (x) => x._r[2](x);
  assert.deepEqual(await run(c('/api/voice/join')), { ok: 1 });
  assert.deepEqual(sent[0], { op: 'join', who: 'p:3' });
  await new Promise((r) => setTimeout(r));
  assert.equal(audited[0][0], 'p:3');
  await assert.rejects(run(c('/api/voice/sync', { connectionId: 'c', epoch: 1 }, { r: 'assist' })), (e) => e.status === 409 && e.extra.code === 'VOICE_FULL');
  assert.equal(sent[1].who, 'assist');
});
