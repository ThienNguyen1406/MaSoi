import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSfuClient, createSessionQueue, mapError, sfuFromEnv, SfuError } from '../src/sfu.js';

const SECRET = 'sekret-123';
const reply = (status, body) => new Response(JSON.stringify(body), { status });

// Fake fetch: records every call, answers from `handler(call, index)`; a thrown error simulates a network failure.
function setup(handler, opts = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    const call = { url, method: init.method, headers: init.headers, body: init.body === undefined ? undefined : JSON.parse(init.body) };
    calls.push(call);
    return handler(call, calls.length - 1, init);
  };
  const sfu = createSfuClient({ appId: 'app1', secret: SECRET, fetch, sleep: async () => {}, ...opts });
  return { sfu, calls };
}
const code = (p) => p.then(() => assert.fail('should reject'), (e) => e.code);

test('createSession: POST sessions/new with bearer secret, returns sessionId', async () => {
  const { sfu, calls } = setup(() => reply(201, { sessionId: 'abc123' }));
  assert.deepEqual(await sfu.createSession(), { sessionId: 'abc123' });
  assert.equal(calls[0].url, 'https://rtc.live.cloudflare.com/v1/apps/app1/sessions/new');
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].headers.authorization, `Bearer ${SECRET}`);
  assert.equal(calls[0].body, undefined);
});

test('createSession rejects a malformed sessionId from the provider', async () => {
  const { sfu } = setup(() => reply(201, { sessionId: '../evil' }));
  assert.equal(await code(sfu.createSession()), 'SFU_BAD_REQUEST');
});

test('newTracks publish: exact OpenAPI body, answer returned', async () => {
  const { sfu, calls } = setup(() => reply(200, { requiresImmediateRenegotiation: false, tracks: [{ trackName: 'microphone', mid: '0' }], sessionDescription: { type: 'answer', sdp: 'ANS' } }));
  const r = await sfu.newTracks('s1', { sessionDescription: { type: 'offer', sdp: 'OFF' }, tracks: [{ location: 'local', mid: '0', trackName: 'microphone' }] });
  assert.equal(calls[0].url, 'https://rtc.live.cloudflare.com/v1/apps/app1/sessions/s1/tracks/new');
  assert.deepEqual(calls[0].body, { sessionDescription: { type: 'offer', sdp: 'OFF' }, tracks: [{ location: 'local', mid: '0', trackName: 'microphone' }] });
  assert.equal(r.sessionDescription.type, 'answer');
  assert.equal(r.requiresImmediateRenegotiation, false);
  assert.deepEqual(r.tracks, [{ trackName: 'microphone', mid: '0' }]);
});

test('newTracks subscribe: no sessionDescription; HTTP 200 with a failed item keeps the good one', async () => {
  const { sfu, calls } = setup(() => reply(200, {
    requiresImmediateRenegotiation: true,
    sessionDescription: { type: 'offer', sdp: 'SFU_OFFER' },
    tracks: [
      { sessionId: 'p1', trackName: 'microphone', mid: '3' },
      { sessionId: 'p2', trackName: 'microphone', errorCode: 'not_found_track_error', errorDescription: 'x' },
    ],
  }));
  const r = await sfu.newTracks('sub', { tracks: [{ location: 'remote', sessionId: 'p1', trackName: 'microphone' }, { location: 'remote', sessionId: 'p2', trackName: 'microphone' }] });
  assert.equal('sessionDescription' in calls[0].body, false);
  assert.equal(r.requiresImmediateRenegotiation, true);
  assert.deepEqual(r.tracks, [{ sessionId: 'p1', trackName: 'microphone', mid: '3' }]);
  assert.deepEqual(r.failed, [{ sessionId: 'p2', trackName: 'microphone', mid: undefined, code: 'SFU_TRACK_NOT_FOUND', sfuCode: 'not_found_track_error' }]);
});

test('newTracks validates the batch before calling out', async () => {
  const { sfu, calls } = setup(() => reply(200, {}));
  assert.equal(await code(sfu.newTracks('s1', { tracks: [] })), 'SFU_BAD_REQUEST');
  assert.equal(await code(sfu.newTracks('s1', { tracks: Array.from({ length: 65 }, () => ({ location: 'remote' })) })), 'SFU_BAD_REQUEST');
  assert.equal(await code(sfu.newTracks('s1', { tracks: [{ location: 'local' }, { location: 'remote' }] })), 'SFU_BAD_REQUEST'); // mixed
  assert.equal(await code(sfu.newTracks('../x', { tracks: [{ location: 'remote' }] })), 'SFU_BAD_REQUEST');
  assert.equal(calls.length, 0);
});

test('a request-level errorCode inside HTTP 200 still throws', async () => {
  const { sfu } = setup(() => reply(200, { errorCode: 'invalid_session_description', errorDescription: 'bad' }));
  assert.equal(await code(sfu.newTracks('s1', { sessionDescription: { type: 'offer', sdp: 'x' }, tracks: [{ location: 'local', mid: '0', trackName: 'microphone' }] })), 'SFU_BAD_SDP');
});

test('error mapping', () => {
  const m = (status, c) => { const e = mapError(status, c); return [e.code, e.retryable]; };
  assert.deepEqual(m(401, 'unauthorized'), ['SFU_UNAUTHORIZED', false]);
  assert.deepEqual(m(404, 'not_found'), ['SFU_APP_NOT_FOUND', false]);
  assert.deepEqual(m(400, 'decoding_error'), ['SFU_BAD_REQUEST', false]);
  assert.deepEqual(m(400, 'invalid_params'), ['SFU_BAD_REQUEST', false]);
  assert.deepEqual(m(413, 'payload_too_large'), ['SFU_PAYLOAD_TOO_LARGE', false]);
  assert.deepEqual(m(410, 'session_error'), ['SFU_SESSION_GONE', false]);
  assert.deepEqual(m(425, 'session_error'), ['SFU_NOT_READY', false]);
  assert.deepEqual(m(500, 'session_error'), ['SFU_SESSION_ERROR', false]);
  assert.deepEqual(m(406, undefined), ['SFU_NEGOTIATION_CONFLICT', false]);
  assert.deepEqual(m(406, 'invalid_session_description'), ['SFU_BAD_SDP', false]);
  assert.deepEqual(m(0, 'empty_track_error'), ['SFU_TRACK_EMPTY', false]);
  assert.deepEqual(m(0, 'close_track_error'), ['SFU_TRACK_CLOSED', false]);
  assert.deepEqual(m(0, 'retryable_transient_error'), ['SFU_TRANSIENT', true]);
  assert.deepEqual(m(0, 'temporarily_unavailable_error'), ['SFU_UNAVAILABLE', true]);
  assert.deepEqual(m(0, 'transport_unavailable_error'), ['SFU_UNAVAILABLE', true]);
  assert.deepEqual(m(0, 'backend_error'), ['SFU_INTERNAL', false]);
  assert.deepEqual(m(503, undefined), ['SFU_UNAVAILABLE', true]);
  assert.deepEqual(m(418, 'who_knows'), ['SFU_INTERNAL', false]);
});

test('timeout aborts the request and reports SFU_UNAVAILABLE', async () => {
  const { sfu } = setup((_c, _i, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))), { timeoutMs: 20 });
  assert.equal(await code(sfu.createSession()), 'SFU_UNAVAILABLE');
});

test('non-JSON or empty 200 body is an internal error, not a success', async () => {
  const { sfu } = setup(() => new Response('<html>', { status: 200 }));
  assert.equal(await code(sfu.createSession()), 'SFU_INTERNAL');
});

test('retries: only idempotent calls (getSession) retry; sessions/new, tracks/new, renegotiate never do', async () => {
  const a = setup((_c, i) => (i < 2 ? reply(503, {}) : reply(200, { tracks: [{ mid: '0', status: 'active' }] })));
  assert.deepEqual((await a.sfu.getSession('s1')).tracks, [{ mid: '0', status: 'active' }]);
  assert.equal(a.calls.length, 3);

  const b = setup(() => reply(503, {}));
  assert.equal(await code(b.sfu.createSession()), 'SFU_UNAVAILABLE');
  assert.equal(b.calls.length, 1);
  const c = setup(() => reply(503, {}));
  assert.equal(await code(c.sfu.newTracks('s1', { tracks: [{ location: 'remote', sessionId: 'p', trackName: 'microphone' }] })), 'SFU_UNAVAILABLE');
  assert.equal(c.calls.length, 1);
  const d = setup(() => reply(503, {}));
  assert.equal(await code(d.sfu.renegotiate('s1', 'ANS')), 'SFU_UNAVAILABLE');
  assert.equal(d.calls.length, 1);

  const e = setup(() => reply(401, { errorCode: 'unauthorized' })); // non-retryable
  assert.equal(await code(e.sfu.getSession('s1')), 'SFU_UNAUTHORIZED');
  assert.equal(e.calls.length, 1);
});

test('getSession gives up after the retry budget', async () => {
  const { sfu, calls } = setup(() => reply(503, {}), { retries: 2 });
  assert.equal(await code(sfu.getSession('s1')), 'SFU_UNAVAILABLE');
  assert.equal(calls.length, 3);
});

test('renegotiate sends the answer in the documented shape', async () => {
  const { sfu, calls } = setup(() => reply(200, {}));
  await sfu.renegotiate('s1', 'ANS');
  assert.equal(calls[0].url, 'https://rtc.live.cloudflare.com/v1/apps/app1/sessions/s1/renegotiate');
  assert.equal(calls[0].method, 'PUT');
  assert.deepEqual(calls[0].body, { sessionDescription: { type: 'answer', sdp: 'ANS' } });
  assert.equal(await code(sfu.renegotiate('s1', '')), 'SFU_BAD_SDP');
});

test('closeTracks: forced body, closed / already closed / failed are separated, unreported mids stay unresolved', async () => {
  const { sfu, calls } = setup(() => reply(200, {
    requiresImmediateRenegotiation: false,
    tracks: [{ mid: '0' }, { mid: '1', errorCode: 'close_track_error' }, { mid: '2', errorCode: 'internal_error' }],
  }), { retries: 0 });
  const r = await sfu.closeTracks('s1', ['0', '1', '2', '3']);
  assert.equal(calls[0].url, 'https://rtc.live.cloudflare.com/v1/apps/app1/sessions/s1/tracks/close');
  assert.equal(calls[0].method, 'PUT');
  assert.deepEqual(calls[0].body, { tracks: [{ mid: '0' }, { mid: '1' }, { mid: '2' }, { mid: '3' }], force: true });
  assert.deepEqual(r.closed, ['0']);
  assert.deepEqual(r.alreadyClosed, ['1']);
  assert.deepEqual(r.failed, [{ mid: '2', code: 'SFU_INTERNAL' }, { mid: '3', code: 'SFU_TRACK_UNREPORTED' }]);
});

test('closeTracks retries only the transient items', async () => {
  const { sfu, calls } = setup((c, i) => (i === 0
    ? reply(200, { tracks: [{ mid: '0' }, { mid: '1', errorCode: 'retryable_transient_error' }] })
    : reply(200, { tracks: [{ mid: '1' }] })));
  const r = await sfu.closeTracks('s1', ['0', '1']);
  assert.deepEqual(calls[1].body, { tracks: [{ mid: '1' }], force: true });
  assert.deepEqual(r, { closed: ['0', '1'], alreadyClosed: [], failed: [] });
});

test('closeTracks retries a network failure, then succeeds', async () => {
  const { sfu, calls } = setup((c, i) => { if (i === 0) throw new Error('socket hang up'); return reply(200, { tracks: [{ mid: '0' }] }); });
  assert.deepEqual((await sfu.closeTracks('s1', ['0'])).closed, ['0']);
  assert.equal(calls.length, 2);
});

test('closeTracks never throws for a provider failure: everything pending is reported failed', async () => {
  const { sfu, calls } = setup(() => reply(401, { errorCode: 'unauthorized' }));
  const r = await sfu.closeTracks('s1', ['0', '1']);
  assert.deepEqual(r.failed, [{ mid: '0', code: 'SFU_UNAUTHORIZED' }, { mid: '1', code: 'SFU_UNAUTHORIZED' }]);
  assert.equal(calls.length, 1); // not retryable
});

test('the secret never appears in errors, even when the network error or provider body contains it', async () => {
  const leak = setup(() => { throw new Error(`boom ${SECRET}`); }, { retries: 0 });
  const err1 = await leak.sfu.createSession().catch((e) => e);
  const echo = setup(() => reply(400, { errorCode: 'invalid_params', errorDescription: `bad ${SECRET}` }));
  const err2 = await echo.sfu.createSession().catch((e) => e);
  for (const e of [err1, err2]) {
    assert.ok(e instanceof SfuError);
    assert.equal(`${e.message}${e.stack?.split('\n')[0]}${JSON.stringify(e)}`.includes(SECRET), false);
  }
});

test('construction: missing config throws; sfuFromEnv returns null when voice is not configured', () => {
  assert.throws(() => createSfuClient({ appId: 'app1', secret: '' }));
  assert.throws(() => createSfuClient({ appId: '../x', secret: 's' }));
  assert.equal(sfuFromEnv({}), null);
  assert.equal(sfuFromEnv({ REALTIME_SFU_APP_ID: 'a' }), null);
  assert.equal(typeof sfuFromEnv({ REALTIME_SFU_APP_ID: 'a', REALTIME_SFU_APP_SECRET: 's' }).createSession, 'function');
});

// ---------- per-session queue ----------

const tick = () => new Promise((r) => setTimeout(r, 0));

test('queue: tasks on one key run strictly one after another', async () => {
  const q = createSessionQueue();
  const log = [];
  const slow = (name, ms) => () => new Promise((res) => { log.push(`start ${name}`); setTimeout(() => { log.push(`end ${name}`); res(name); }, ms); });
  const out = await Promise.all([q.run('a', slow('1', 20)), q.run('a', slow('2', 1)), q.run('a', slow('3', 1))]);
  assert.deepEqual(out, ['1', '2', '3']);
  assert.deepEqual(log, ['start 1', 'end 1', 'start 2', 'end 2', 'start 3', 'end 3']);
});

test('queue: different keys run in parallel', async () => {
  const q = createSessionQueue();
  const log = [];
  const t = (name, ms) => () => new Promise((res) => { log.push(`start ${name}`); setTimeout(() => { log.push(`end ${name}`); res(); }, ms); });
  await Promise.all([q.run('a', t('a', 20)), q.run('b', t('b', 1))]);
  assert.deepEqual(log, ['start a', 'start b', 'end b', 'end a']);
});

test('queue: a rejected task does not block the next, and idle lanes are released', async () => {
  const q = createSessionQueue();
  const bad = q.run('a', async () => { throw new Error('boom'); });
  const good = q.run('a', async () => 'ok');
  await assert.rejects(bad, /boom/);
  assert.equal(await good, 'ok');
  await tick();
  assert.equal(q.size, 0);
});

test('queue: cancel rejects waiting tasks but not the running one; later tasks run normally', async () => {
  const q = createSessionQueue();
  let release;
  const running = q.run('a', () => new Promise((r) => { release = () => r('done'); }));
  await tick(); // let it actually start: cancel only drops tasks that have not started
  const waiting = q.run('a', async () => 'never');
  q.cancel('a');
  const after = q.run('a', async () => 'fresh');
  release();
  assert.equal(await running, 'done');
  assert.equal(await code(waiting), 'SFU_QUEUE_CANCELLED');
  assert.equal(await after, 'fresh');
});
