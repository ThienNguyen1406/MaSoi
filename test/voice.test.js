import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVoice, permissionsOf, MAX_PARTICIPANTS } from '../src/voice.js';
import { SfuError } from '../src/sfu.js';

const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const codeOf = (p) => p.then(() => assert.fail('should reject'), (e) => e.extra?.code ?? e.code);

// In-memory ports. `roster` is the fake D1: tests edit it to kill / revive / remove people.
function mk(opts = {}) {
  let t = 1_000_000, n = 0, ids = 0;
  const data = new Map();
  const store = { puts: 0, get: async (k) => (data.has(k) ? structuredClone(data.get(k)) : undefined), put: async (k, v) => { store.puts++; data.set(k, structuredClone(v)); } };
  const roster = new Map();
  const events = [], calls = [], pending = [];
  const h = { roster, events, calls, store, data, closeFail: false, rosterReads: 0 };
  const defaultNew = (sid, req) => req.tracks[0].location === 'local'
    ? { requiresImmediateRenegotiation: false, sessionDescription: { type: 'answer', sdp: 'ANS' }, tracks: [{ trackName: 'microphone', mid: req.tracks[0].mid }], failed: [] }
    : { requiresImmediateRenegotiation: true, sessionDescription: { type: 'offer', sdp: 'OFFER' }, tracks: req.tracks.map((x, i) => ({ sessionId: x.sessionId, trackName: x.trackName, mid: String(i) })), failed: [] };
  const sfu = opts.noSfu ? null : {
    createSession: async () => { calls.push(['createSession']); return { sessionId: `s${++n}` }; },
    newTracks: async (sid, req) => { calls.push(['newTracks', sid, req]); return (opts.newTracks ?? defaultNew)(sid, req, defaultNew); },
    renegotiate: async (sid, sdp) => { calls.push(['renegotiate', sid, sdp]); return {}; },
    closeTracks: async (sid, mids) => { calls.push(['closeTracks', sid, mids]); return h.closeFail ? { closed: [], alreadyClosed: [], failed: mids.map((mid) => ({ mid, code: 'SFU_INTERNAL' })) } : { closed: mids, alreadyClosed: [], failed: [] }; },
  };
  const make = () => createVoice({
    store, sfu, roster: async () => { h.rosterReads++; return new Map(roster); }, now: () => t, id: () => `id${++ids}`, heartbeatMs: 45_000,
    emit: (to, msg) => events.push({ to, msg }), defer: (p) => pending.push(p.catch(() => {})),
  });
  h.v = make();
  h.reload = () => { h.v = make(); return h.v; };
  h.tick = (ms) => { t += ms; };
  h.settle = async () => { while (pending.length) await pending.shift(); };
  h.add = (pid, kind = 'player', life = 'alive') => roster.set(pid, { pid, kind, playerId: kind === 'player' ? Number(pid.slice(2)) : undefined, name: `Tên ${pid}`, life });
  h.join = async (pid) => { if (!roster.has(pid)) h.add(pid); const c = await h.v.join({ pid }); return { pid, ...c }; };
  h.closes = () => calls.filter((c) => c[0] === 'closeTracks');
  h.live = async (pid) => { // join + publish + browser reports connected
    const c = await h.join(pid);
    await h.v.publish(pid, { ...c, mid: '0', sdp: 'OFFER' });
    await h.v.heartbeat(pid, { ...c, pubConnected: true });
    return c;
  };
  return h;
}
const conn = (c) => ({ connectionId: c.connectionId, epoch: c.epoch });

test('permissionsOf: GM, alive, revived publish; dead listens; unknown gets nothing', () => {
  assert.deepEqual(permissionsOf({ kind: 'gm' }), { canPublish: true, canSubscribe: true });
  assert.deepEqual(permissionsOf({ kind: 'assist' }), { canPublish: true, canSubscribe: true });
  assert.equal(permissionsOf({ kind: 'player', life: 'alive' }).canPublish, true);
  assert.equal(permissionsOf({ kind: 'player', life: 'revived' }).canPublish, true);
  assert.deepEqual(permissionsOf({ kind: 'player', life: 'dead' }), { canPublish: false, canSubscribe: true });
  assert.deepEqual(permissionsOf(null), { canPublish: false, canSubscribe: false });
});

test('join: only people the roster allows; permissions come from the roster', async () => {
  const h = mk();
  assert.equal(await codeOf(h.v.join({ pid: 'p:1' })), 'VOICE_NOT_ALLOWED'); // no role yet
  h.add('gm', 'gm'); h.add('p:1'); h.add('p:2', 'player', 'dead'); h.add('p:3', 'player', 'revived');
  assert.equal((await h.v.join({ pid: 'gm' })).canPublish, true);
  assert.equal((await h.v.join({ pid: 'p:1' })).canPublish, true);
  const dead = await h.v.join({ pid: 'p:2' });
  assert.deepEqual([dead.canPublish, dead.canSubscribe, dead.life], [false, true, 'dead']);
  assert.equal((await h.v.join({ pid: 'p:3' })).life, 'alive');
});

test('join: the 51st participant is rejected before any SFU call; a rejoin of an existing one still works', async () => {
  const h = mk();
  for (let i = 1; i <= MAX_PARTICIPANTS + 1; i++) h.add(`p:${i}`);
  for (let i = 1; i <= MAX_PARTICIPANTS; i++) await h.v.join({ pid: `p:${i}` });
  assert.equal(await codeOf(h.v.join({ pid: `p:${MAX_PARTICIPANTS + 1}` })), 'VOICE_FULL');
  assert.equal((await h.v.join({ pid: 'p:7' })).epoch, 2);
  assert.equal((await h.v.snapshot()).count, MAX_PARTICIPANTS);
  assert.equal(h.calls.length, 0);
});

test('join is idempotent per player: a new connection replaces the old one, old ids go stale', async () => {
  const h = mk();
  const c1 = await h.live('p:1');
  const c2 = await h.join('p:1');
  assert.equal(c2.epoch, 2);
  assert.notEqual(c2.connectionId, c1.connectionId);
  assert.equal((await h.v.snapshot()).count, 1);
  assert.equal(await codeOf(h.v.heartbeat('p:1', conn(c1))), 'VOICE_STALE_EPOCH');
  assert.equal(await codeOf(h.v.publish('p:1', { ...conn(c1), mid: '0', sdp: 'X' })), 'VOICE_STALE_EPOCH');
  assert.equal(await codeOf(h.v.sync('p:1', conn(c1))), 'VOICE_STALE_EPOCH');
  await h.settle();
  assert.deepEqual(h.closes(), [['closeTracks', 's1', ['0']]]); // the old microphone was closed, never reused
});

test('publish: documented request, answer returned, discoverable only after the browser reports connected', async () => {
  const h = mk();
  const a = await h.join('p:1');
  const r = await h.v.publish('p:1', { ...conn(a), mid: '0', sdp: 'OFFER' });
  assert.deepEqual(r, { sdp: 'ANS' });
  assert.deepEqual(h.calls.find((c) => c[0] === 'newTracks').slice(1), ['s1', { sessionDescription: { type: 'offer', sdp: 'OFFER' }, tracks: [{ location: 'local', mid: '0', trackName: 'microphone' }] }]);
  const b = await h.join('p:2');
  assert.equal((await h.v.sync('p:2', conn(b))).sdp, null); // PUBLISHED but not LIVE yet: nothing to hear
  assert.equal((await h.v.heartbeat('p:1', { ...conn(a), pubConnected: true })).publishing, true);
  assert.equal((await h.v.sync('p:2', conn(b))).sdp, 'OFFER');
});

test('publish: a dead player is listen-only and no SFU call is made', async () => {
  const h = mk();
  h.add('p:1', 'player', 'dead');
  const a = await h.join('p:1');
  assert.equal(await codeOf(h.v.publish('p:1', { ...conn(a), mid: '0', sdp: 'X' })), 'VOICE_LISTEN_ONLY');
  assert.equal(h.calls.length, 0);
});

test('publish: refuses a second microphone and a bad payload', async () => {
  const h = mk();
  const a = await h.live('p:1');
  assert.equal(await codeOf(h.v.publish('p:1', { ...conn(a), mid: '1', sdp: 'X' })), 'VOICE_ALREADY_PUBLISHING');
  const b = await h.join('p:2');
  assert.equal(await codeOf(h.v.publish('p:2', { ...conn(b), mid: '', sdp: 'X' })), undefined); // 400 validation (no voice code)
});

test('publish failure leaves nothing stuck in NEGOTIATING and maps the SFU error', async () => {
  const h = mk({ newTracks: async () => { throw new SfuError('SFU_UNAVAILABLE', { retryable: true }); } });
  const a = await h.join('p:1');
  assert.equal(await codeOf(h.v.publish('p:1', { ...conn(a), mid: '0', sdp: 'X' })), 'SFU_UNAVAILABLE');
  assert.equal(h.data.get('voice').participants['p:1'].pub, null);
});

test('publish: a failed track item is an error and an allocated track is queued for closing', async () => {
  const h = mk({ newTracks: async () => ({ requiresImmediateRenegotiation: false, sessionDescription: null, tracks: [{ mid: '0' }], failed: [] }) });
  const a = await h.join('p:1');
  assert.equal(await codeOf(h.v.publish('p:1', { ...conn(a), mid: '0', sdp: 'X' })), 'VOICE_PUBLISH_FAILED');
  await h.settle();
  assert.deepEqual(h.closes(), [['closeTracks', 's1', ['0']]]);
});

test('sync: hears every live microphone except its own, and the client cannot choose whom', async () => {
  const h = mk();
  const a = await h.live('p:1');
  await h.live('p:2');
  const c = await h.join('p:3');
  h.add('p:9'); await h.join('p:9'); // joined but silent: never subscribed
  const r = await h.v.sync('p:3', { ...conn(c), userIds: ['p:9'] }); // extra input is ignored
  assert.deepEqual(r.tracks.map((x) => x.pid).sort(), ['p:1', 'p:2']);
  assert.deepEqual(h.calls.find((x) => x[0] === 'newTracks' && x[2].tracks[0].location === 'remote')[2].tracks.map((x) => x.sessionId).sort(), ['s1', 's2']);
  const own = await h.v.sync('p:1', conn(a)); // a publisher hears the others, not itself
  assert.deepEqual(own.tracks.map((x) => x.pid), ['p:2']);
});

test('dead players can subscribe', async () => {
  const h = mk();
  await h.live('p:1');
  h.add('p:2', 'player', 'dead');
  const d = await h.join('p:2');
  assert.equal((await h.v.sync('p:2', conn(d))).sdp, 'OFFER');
});

test('sync/answer: token must match, answers cannot be replayed, overlapping syncs are BUSY, a lost exchange replaces the session', async () => {
  const h = mk();
  await h.live('p:1');
  const b = await h.join('p:2');
  const r = await h.v.sync('p:2', conn(b));
  assert.equal(await codeOf(h.v.syncAnswer('p:2', { ...conn(b), token: 'nope', sdp: 'A' })), 'VOICE_STALE_ANSWER');
  assert.equal(await codeOf(h.v.sync('p:2', conn(b))), 'VOICE_BUSY'); // exchange still open
  await h.v.syncAnswer('p:2', { ...conn(b), token: r.token, sdp: 'ANSWER' });
  assert.deepEqual(h.calls.filter((c) => c[0] === 'renegotiate'), [['renegotiate', 's2', 'ANSWER']]);
  assert.equal(await codeOf(h.v.syncAnswer('p:2', { ...conn(b), token: r.token, sdp: 'ANSWER' })), 'VOICE_STALE_ANSWER'); // replay

  // a second listener never answers: after the lease the session is replaced and the browser must reset
  await h.live('p:3');
  const c = await h.join('p:4');
  const r1 = await h.v.sync('p:4', conn(c));
  h.tick(11_000);
  const r2 = await h.v.sync('p:4', conn(c));
  assert.equal(r2.reset, true);
  assert.notEqual(r2.token, r1.token);
  assert.equal(h.calls.filter((x) => x[0] === 'createSession').length, 5); // p1 pub, p2 sub, p3 pub, p4 sub x2
});

test('a failed subscribe asks the browser to rebuild its receiving connection', async () => {
  let first = true;
  const h = mk({ newTracks: async (sid, req, def) => {
    if (req.tracks[0].location === 'remote' && first) { first = false; throw new SfuError('SFU_UNAVAILABLE', { retryable: true }); }
    return def(sid, req);
  } });
  await h.live('p:1');
  const b = await h.join('p:2');
  assert.equal(await codeOf(h.v.sync('p:2', conn(b))), 'SFU_UNAVAILABLE');
  const r = await h.v.sync('p:2', conn(b));
  assert.equal(r.sdp, 'OFFER');
  assert.equal(r.reset, true);
});

test('death: the microphone is force-closed exactly once, listeners drop it, everyone notified', async () => {
  const h = mk();
  await h.live('p:1'); // s1
  await h.live('p:2'); // s2
  const c = await h.join('p:3'); // listener
  const hear = await h.v.sync('p:3', conn(c));
  await h.v.syncAnswer('p:3', { ...conn(c), token: hear.token, sdp: 'A' });
  h.events.length = 0; h.calls.length = 0;

  h.roster.get('p:1').life = 'dead';
  await h.v.reconcile(); await h.v.reconcile(); // repeated reconcile must not close twice
  await h.settle();
  assert.deepEqual(h.closes(), [['closeTracks', 's1', ['0']]]);
  const p1 = (await h.v.snapshot()).participants.find((x) => x.pid === 'p:1');
  assert.deepEqual([p1.canPublish, p1.life, p1.publishing], [false, 'dead', false]);
  assert.ok(h.events.some((e) => e.msg.ev === 'perm' && e.msg.pid === 'p:1'));

  await h.v.sync('p:3', conn(c)); // listener drops the dead mic on ITS receiving session (forced close, no SDP)
  await h.settle();
  assert.ok(h.closes().some((x) => x[1] === 's3'));
});

test('voice disabled without SFU credentials', async () => {
  const h = mk({ noSfu: true });
  h.add('gm', 'gm');
  assert.equal(h.v.enabled, false);
  assert.equal(await codeOf(h.v.join({ pid: 'gm' })), 'VOICE_DISABLED');
});

test('heartbeat expiry drops a silent participant and closes their mic; alarm is armed while anyone is in', async () => {
  const h = mk();
  await h.live('p:1');
  assert.ok((await h.v.nextAlarmAt()) > 0);
  h.tick(45_000);
  await h.v.onAlarm(); // offline, grace period starts
  assert.equal((await h.v.snapshot()).count, 1);
  h.tick(90_000);
  await h.v.onAlarm();
  await h.settle();
  assert.equal((await h.v.snapshot()).count, 0);
  assert.deepEqual(h.closes(), [['closeTracks', 's1', ['0']]]);
});

test('a roster removal (kicked / game ended) removes the participant', async () => {
  const h = mk();
  await h.live('p:1');
  h.roster.delete('p:1');
  await h.v.reconcile(); await h.settle();
  assert.equal((await h.v.snapshot()).count, 0);
  assert.equal(h.closes().length, 1);
});

test('failed close is retried from the persisted queue, with backoff', async () => {
  const h = mk();
  const c = await h.live('p:1');
  h.closeFail = true;
  await h.v.leave('p:1', conn(c)); await h.settle();
  assert.equal(h.closes().length, 1);
  assert.ok(h.data.get('voice').cleanup.length >= 1);
  h.closeFail = false;
  h.tick(5_000);
  await h.v.onAlarm(); await h.settle();
  assert.equal(h.closes().length, 2);
  assert.equal(h.data.get('voice').cleanup.length, 0);
});

test('state survives a Durable Object restart', async () => {
  const h = mk();
  const c = await h.live('p:1');
  h.reload();
  assert.equal((await h.v.snapshot()).count, 1);
  assert.equal((await h.v.heartbeat('p:1', { ...conn(c), pubConnected: true })).publishing, true);
});
