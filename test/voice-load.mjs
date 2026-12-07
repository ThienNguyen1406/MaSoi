// Service-level load model with a FAKE SFU (no network, no real audio). Measures what OUR code does as N grows:
// SFU calls, tracks per subscribe, storage writes, time. It says nothing about real Cloudflare latency or audio quality.
// Usage: node test/voice-load.mjs
import { createVoice } from '../src/voice.js';

async function run(n) {
  let sid = 0, t = 1e6, writes = 0, bytes = 0;
  const calls = { createSession: 0, newTracks: 0, closeTracks: 0, renegotiate: 0 };
  let maxTracks = 0;
  const data = new Map();
  const store = { get: async (k) => data.get(k), put: async (k, v) => { writes++; bytes += JSON.stringify(v).length; data.set(k, structuredClone(v)); } };
  const roster = new Map(); roster.set('gm', { pid: 'gm', kind: 'gm', name: 'GM', life: 'alive' });
  for (let i = 1; i < n; i++) roster.set(`p:${i}`, { pid: `p:${i}`, kind: 'player', playerId: i, name: `P${i}`, life: 'alive' });
  const sfu = {
    createSession: async () => { calls.createSession++; return { sessionId: `s${++sid}` }; },
    newTracks: async (s, r) => { calls.newTracks++; if (r.tracks[0].location === 'local') return { requiresImmediateRenegotiation: false, sessionDescription: { type: 'answer', sdp: 'A' }, tracks: [{ mid: r.tracks[0].mid }], failed: [] };
      maxTracks = Math.max(maxTracks, r.tracks.length);
      return { requiresImmediateRenegotiation: true, sessionDescription: { type: 'offer', sdp: 'O' }, tracks: r.tracks.map((x, i) => ({ sessionId: x.sessionId, mid: String(i) })), failed: [] }; },
    renegotiate: async () => { calls.renegotiate++; return {}; },
    closeTracks: async (s, mids) => { calls.closeTracks++; return { closed: mids, alreadyClosed: [], failed: [] }; },
  };
  const pend = [];
  const v = createVoice({ store, sfu, roster: async () => new Map(roster), now: () => t, emit: () => {}, defer: (p) => pend.push(p.catch(() => {})), heartbeatMs: 45000 });
  const t0 = performance.now();
  const cs = new Map();
  for (const pid of roster.keys()) { const c = await v.join({ pid }); cs.set(pid, c); await v.publish(pid, { ...c, mid: '0', sdp: 'X' }); await v.heartbeat(pid, { ...c, pubConnected: true }); }
  const joinMs = performance.now() - t0;
  const t1 = performance.now();
  await Promise.all([...cs].map(async ([pid, c]) => { const r = await v.sync(pid, c); await v.syncAnswer(pid, { ...c, token: r.token, sdp: 'A' }); }));
  const syncMs = performance.now() - t1;
  // death storm: a third of the players die at once
  const t2 = performance.now(); let dead = 0;
  for (const e of roster.values()) if (e.kind === 'player' && dead < Math.floor(n / 3)) { e.life = 'dead'; dead++; }
  await v.reconcile(); await Promise.all(pend); const stormMs = performance.now() - t2;
  const snap = await v.snapshot();
  const resync = await Promise.all([...cs].map(([pid, c]) => v.sync(pid, c)));
  const stateKB = (JSON.stringify(data.get('voice')).length / 1024).toFixed(1);
  console.log(`N=${String(n).padStart(2)} joined+published ${joinMs.toFixed(0)}ms | all subscribe ${syncMs.toFixed(0)}ms | max tracks/subscribe ${maxTracks} | SFU calls ${JSON.stringify(calls)} | death-storm(${dead}) ${stormMs.toFixed(0)}ms | live after ${snap.participants.filter((p) => p.publishing).length} | resync dropped ok ${resync.every((r) => r.sdp === null)} | state ${stateKB}KB | writes ${writes}`);
}
for (const n of [5, 10, 20, 30, 50]) await run(n);
