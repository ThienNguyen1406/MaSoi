// Voice room coordinator. Pure logic: storage, SFU, clock, roster and event delivery are injected, so test/voice.test.js
// runs it in plain Node. The Room Durable Object wires the real ports (src/room.js).
//
// Source of truth for WHO may be in voice and who may speak is D1 (session_players.life, assignments), read through
// `roster()` and never from the browser. This service owns the voice state only: participants, SFU session references,
// the track registry, heartbeats and cleanup. Browsers only ever see opaque connection ids and player ids, never SFU ids
// of other people.
import { fail } from './game.js';
import { SfuError, createSessionQueue } from './sfu.js';

export const MAX_PARTICIPANTS = 50; // 49 players + 1 GM
const KEY = 'voice';
const TRACK = 'microphone';
const LEASE_MS = 10_000;          // an SDP exchange left open longer than this is considered lost (Cloudflare: replace the connection)
const BEAT_PERSIST_MS = 20_000;   // heartbeats live in memory; storage is rewritten at most this often
const CLEANUP_BACKOFF_MS = 1000;
const CLEANUP_MAX_BACKOFF_MS = 60_000;
const CLEANUP_MAX_ATTEMPTS = 8;
const MAX_SDP = 128 * 1024;

/** Who may publish / subscribe, from the authoritative D1 entry (null = not allowed in voice at all). */
export const permissionsOf = (entry) =>
  !entry ? { canPublish: false, canSubscribe: false }
    : { canPublish: entry.kind !== 'player' || (entry.life ?? 'alive') !== 'dead', canSubscribe: true }; // revived = alive

const lifeOf = (entry) => (entry.kind === 'player' && entry.life === 'dead' ? 'dead' : 'alive');
const tagOf = (p) => (p.kind === 'player' ? `player:${p.playerId}` : 'gm'); // the assistant GM shares the GM's socket tag
const str = (v, max, field) => { if (typeof v !== 'string' || !v || v.length > max) fail(400, `${field} không hợp lệ`); return v; };

/**
 * @param {object} d
 * @param d.store     DO-storage-like { get(key), put(key, value) }
 * @param d.sfu       client from src/sfu.js, or null when voice is not configured
 * @param d.roster    async () => Map(pid -> { pid, kind:'gm'|'assist'|'player', playerId?, name, life:'alive'|'dead'|'revived' }); empty when no live session
 * @param d.emit      (tags[], message) => void, best effort
 * @param d.defer     (promise) => void, runs background work (the Room passes ctx.waitUntil)
 */
export function createVoice({ store, sfu, roster, emit, defer = (p) => { p.catch(() => {}); }, now = Date.now, queue = createSessionQueue(), heartbeatMs = 45_000, id = () => crypto.randomUUID() }) {
  let st = null, loading = null, savedAt = 0;

  async function ready() {
    if (st) return st;
    loading ??= store.get(KEY).then((v) => {
      st = v ?? { rev: 0, participants: {}, cleanup: [] };
      for (const p of Object.values(st.participants)) p.lastBeatAt = Math.max(p.lastBeatAt, now()); // wake-up grace: a sleeping DO heard no beats
      return st;
    });
    await loading;
    return st;
  }
  const save = () => { savedAt = now(); return store.put(KEY, st); };
  const need = () => { if (!sfu) fail(503, 'Voice chưa được bật', { code: 'VOICE_DISABLED' }); };

  async function sfuCall(fn) {
    try { return await fn(); } catch (e) {
      if (!(e instanceof SfuError)) throw e;
      if (e.code === 'SFU_QUEUE_CANCELLED') fail(409, 'Kết nối voice đã cũ, hãy vào lại', { code: 'VOICE_STALE_EPOCH' });
      console.error('voice: SFU call failed', e.code, e.status, e.sfuCode); // no secrets, SDP or provider text
      return fail(e.retryable ? 503 : 502, 'Dịch vụ voice đang gặp sự cố, thử lại sau', { code: e.code });
    }
  }

  const targets = () => [...new Set(Object.values(st.participants).map(tagOf))];
  const bump = (msg, extra = []) => { st.rev++; emit([...new Set([...targets(), ...extra])], { type: 'voice', rev: st.rev, ...msg }); };
  const view = (p) => ({ pid: p.pid, name: p.name, kind: p.kind, life: p.life, canPublish: p.canPublish, connected: p.connected, selfMuted: p.selfMuted, publishing: p.pub?.state === 'LIVE' });

  const enqueueClose = (sessionId, mid) => {
    if (!sessionId || !mid || st.cleanup.some((c) => c.sessionId === sessionId && c.mid === mid)) return;
    st.cleanup.push({ sessionId, mid, attempts: 0, nextAt: now() });
  };
  /** Takes the microphone out of discovery and queues its forced close. */
  const withdraw = (p) => { if (p.pub?.mid) enqueueClose(p.pub.sessionId, p.pub.mid); p.pub = null; };
  /** Server throws its subscriber session away; the client must build a fresh one on its next sync. */
  const discardSub = (p) => { if (p.sub) queue.cancel(p.sub.sessionId); p.sub = null; p.resetSub = true; };
  const retire = (p) => { withdraw(p); if (p.sub) queue.cancel(p.sub.sessionId); p.sub = null; };
  const dropSync = (pid, reason) => {
    const p = st.participants[pid];
    if (!p) return;
    const to = targets();
    retire(p);
    delete st.participants[pid];
    bump({ ev: 'left', pid, reason }, to);
  };

  function own(pid, connectionId, epoch) {
    const p = st.participants[pid];
    if (!p) fail(409, 'Bạn chưa vào phòng voice', { code: 'VOICE_NOT_JOINED' });
    if (p.connectionId !== connectionId || p.epoch !== epoch) fail(409, 'Kết nối voice đã cũ, hãy vào lại', { code: 'VOICE_STALE_EPOCH' });
    return p;
  }
  const stale = (p, pid, epoch) => st.participants[pid] !== p || p.epoch !== epoch;
  const failStale = () => fail(409, 'Kết nối voice đã cũ, hãy vào lại', { code: 'VOICE_STALE_EPOCH' });

  // ---------- cleanup of provider resources ----------
  let flushing = null;
  function flush() {
    if (!sfu) return Promise.resolve();
    flushing ??= (async () => {
      try {
        await ready();
        const due = st.cleanup.filter((c) => c.nextAt <= now());
        const bySession = Map.groupBy(due, (c) => c.sessionId);
        for (const [sessionId, items] of bySession) {
          let failed = new Set(items.map((c) => c.mid));
          try {
            const r = await queue.run(sessionId, () => sfu.closeTracks(sessionId, items.map((c) => c.mid)));
            failed = new Set(r.failed.map((f) => f.mid));
          } catch { /* keep everything for the next attempt */ }
          for (const c of items) {
            if (!failed.has(c.mid)) { st.cleanup = st.cleanup.filter((x) => x !== c); continue; } // closed or already closed
            c.attempts++;
            if (c.attempts >= CLEANUP_MAX_ATTEMPTS) st.cleanup = st.cleanup.filter((x) => x !== c); // give up: the SFU also reclaims silent tracks after 30 s
            else c.nextAt = now() + Math.min(CLEANUP_MAX_BACKOFF_MS, CLEANUP_BACKOFF_MS * 2 ** c.attempts);
          }
        }
        if (due.length) await save();
      } finally { flushing = null; }
    })();
    return flushing;
  }

  // ---------- reconcile with D1 ----------
  let recon = null, again = false;
  /** Re-reads who may be in voice and who may speak. Called on every app `changed` broadcast, and before a publish. */
  function reconcile() {
    if (recon) { again = true; return recon; }
    recon = (async () => {
      try {
        await ready();
        do {
          again = false;
          if (!Object.keys(st.participants).length) break; // nobody in voice: no D1 read at all
          const r = await roster();
          let dirty = false;
          for (const p of Object.values(st.participants)) {
            const e = r.get(p.pid);
            if (!e) { dropSync(p.pid, 'not_allowed'); dirty = true; continue; }
            const perm = permissionsOf(e), life = lifeOf(e);
            if (p.canPublish && !perm.canPublish) withdraw(p); // death: stop the microphone now, keep the listening session
            if (p.canPublish !== perm.canPublish || p.life !== life || p.name !== e.name) {
              Object.assign(p, perm, { life, name: e.name });
              bump({ ev: 'perm', pid: p.pid });
              dirty = true;
            }
          }
          if (dirty) { await save(); defer(flush()); }
        } while (again);
      } finally { recon = null; }
    })();
    return recon;
  }

  return {
    enabled: !!sfu,
    reconcile,
    flush,

    async snapshot() {
      const s = await ready();
      const list = Object.values(s.participants);
      return { enabled: !!sfu, rev: s.rev, count: list.length, participants: list.map(view) };
    },

    async join(who) {
      need();
      const s = await ready();
      const entry = (await roster()).get(who.pid);
      if (!entry) fail(403, 'Bạn chưa được vào phòng voice (cần được duyệt và có role)', { code: 'VOICE_NOT_ALLOWED' });
      const old = s.participants[who.pid];
      if (!old && Object.keys(s.participants).length >= MAX_PARTICIPANTS) fail(409, 'Phòng voice đã đầy (tối đa 50 người)', { code: 'VOICE_FULL' });
      if (old) retire(old); // a new connection replaces the old one
      const t = now();
      const p = s.participants[who.pid] = {
        pid: who.pid, kind: entry.kind, playerId: entry.playerId, name: entry.name, life: lifeOf(entry), ...permissionsOf(entry),
        connectionId: id(), epoch: (old?.epoch ?? 0) + 1, selfMuted: false, connected: true, pub: null, sub: null, resetSub: false,
        joinedAt: old?.joinedAt ?? t, lastBeatAt: t,
      };
      bump({ ev: old ? 'updated' : 'joined', pid: p.pid });
      await save();
      defer(flush());
      return { connectionId: p.connectionId, epoch: p.epoch, canPublish: p.canPublish, canSubscribe: p.canSubscribe, life: p.life, rev: s.rev };
    },

    /** Browser publisher offer -> SFU answer. The microphone becomes discoverable once the browser reports it connected (heartbeat). */
    async publish(pid, { connectionId, epoch, mid, sdp }) {
      need();
      await ready();
      own(pid, connectionId, epoch);
      mid = str(mid, 32, 'mid'); sdp = str(sdp, MAX_SDP, 'sdp');
      await reconcile(); // fresh permission straight from D1, not only the cached flag
      let p = own(pid, connectionId, epoch);
      if (!p.canPublish) fail(403, 'Bạn đang ở chế độ chỉ nghe', { code: 'VOICE_LISTEN_ONLY' });
      if (p.pub) fail(409, 'Bạn đã bật mic rồi', { code: 'VOICE_ALREADY_PUBLISHING' });

      const { sessionId } = await sfuCall(() => sfu.createSession());
      if (stale(p, pid, epoch) || p.pub) failStale();
      p.pub = { sessionId, mid: null, trackName: TRACK, state: 'NEGOTIATING', since: now() };
      await save(); // the provider session id is persisted before it is used

      let res;
      try {
        res = await queue.run(sessionId, () => sfuCall(() =>
          sfu.newTracks(sessionId, { sessionDescription: { type: 'offer', sdp }, tracks: [{ location: 'local', mid, trackName: TRACK }] })));
      } catch (e) {
        if (!stale(p, pid, epoch) && p.pub?.sessionId === sessionId) { p.pub = null; await save(); }
        throw e;
      }
      const track = res.tracks[0];
      if (!track || res.failed.length || res.sessionDescription?.type !== 'answer') {
        if (track?.mid != null) enqueueClose(sessionId, String(track.mid));
        if (!stale(p, pid, epoch) && p.pub?.sessionId === sessionId) p.pub = null;
        await save(); defer(flush());
        fail(502, 'Không bật được mic, thử lại', { code: 'VOICE_PUBLISH_FAILED' });
      }
      // The player may have died, left or reconnected while the SFU call was in flight: close the new track at once.
      p = st.participants[pid];
      if (!p || p.epoch !== epoch || !p.canPublish || p.pub?.sessionId !== sessionId) {
        enqueueClose(sessionId, String(track.mid ?? mid));
        await save(); defer(flush());
        fail(409, 'Quyền nói đã thay đổi, hãy thử lại', { code: p?.canPublish === false ? 'VOICE_LISTEN_ONLY' : 'VOICE_STALE_EPOCH' });
      }
      p.pub = { ...p.pub, mid: String(track.mid ?? mid), state: 'PUBLISHED' };
      await save();
      return { sdp: res.sessionDescription.sdp };
    },

    async heartbeat(pid, { connectionId, epoch, pubConnected, selfMuted }) {
      await ready();
      const p = own(pid, connectionId, epoch);
      let dirty = false;
      p.lastBeatAt = now();
      if (!p.connected) { p.connected = true; delete p.offlineAt; bump({ ev: 'updated', pid }); dirty = true; }
      if (typeof selfMuted === 'boolean' && selfMuted !== p.selfMuted) { p.selfMuted = selfMuted; bump({ ev: 'updated', pid }); dirty = true; }
      if (pubConnected === true && p.pub?.state === 'PUBLISHED') { p.pub.state = 'LIVE'; bump({ ev: 'pub', pid }); dirty = true; }
      if (dirty || now() - savedAt >= BEAT_PERSIST_MS) await save();
      return { rev: st.rev, canPublish: p.canPublish, canSubscribe: p.canSubscribe, life: p.life, publishing: p.pub?.state === 'LIVE' };
    },

    /**
     * Brings the caller's receiving session in line with the publications THEY ARE ALLOWED to hear: every live
     * microphone except their own. The browser cannot name what to subscribe to. Returns an SFU offer to answer
     * (`sdp` + `token`) when tracks were added, `reset:true` when the browser must discard its receiving connection first.
     */
    async sync(pid, { connectionId, epoch }) {
      need();
      await ready();
      let p = own(pid, connectionId, epoch);
      if (!p.canSubscribe) fail(403, 'Bạn không được nghe phòng voice', { code: 'VOICE_FORBIDDEN' });
      if (p.sub?.lease) {
        if (now() - p.sub.lease.since < LEASE_MS) fail(409, 'Đang kết nối âm thanh, thử lại sau giây lát', { code: 'VOICE_BUSY' });
        discardSub(p); // the exchange never finished: replace the connection
      }
      const reset = p.resetSub; p.resetSub = false;

      const live = Object.values(st.participants).filter((q) => q.pid !== pid && q.pub?.state === 'LIVE');
      const wantFrom = new Map(live.map((q) => [q.pid, q.pub.sessionId]));
      const have = p.sub?.mids ?? {};
      const drop = Object.keys(have).filter((k) => wantFrom.get(k) !== have[k].from); // gone, or republished on a new session
      const add = live.filter((q) => have[q.pid]?.from !== q.pub.sessionId);

      if (drop.length) { // forced close on the receiving session: no SDP exchange
        const subSession = p.sub.sessionId;
        const mids = drop.map((k) => have[k].mid);
        for (const k of drop) delete have[k];
        const r = await queue.run(subSession, () => sfu.closeTracks(subSession, mids)).catch(() => ({ failed: mids.map((mid) => ({ mid })) }));
        if (stale(p, pid, epoch)) failStale();
        for (const f of r.failed) enqueueClose(subSession, f.mid);
        await save(); defer(flush());
      }
      const mapping = () => Object.entries(p.sub?.mids ?? {}).map(([k, v]) => ({ pid: k, mid: v.mid }));
      if (!add.length) return { reset, sdp: null, token: null, tracks: mapping(), failed: [] };

      if (!p.sub) {
        const { sessionId } = await sfuCall(() => sfu.createSession());
        if (stale(p, pid, epoch) || p.sub) failStale();
        p.sub = { sessionId, mids: {}, lease: null };
      }
      const sessionId = p.sub.sessionId, token = id();
      p.sub.lease = { token, since: now() };
      await save(); // lease first: if the DO dies mid-exchange the lease expiry replaces the session
      const asked = new Map(add.map((q) => [q.pub.sessionId, q.pid]));
      let res;
      try {
        res = await queue.run(sessionId, () => sfuCall(() =>
          sfu.newTracks(sessionId, { tracks: add.map((q) => ({ location: 'remote', sessionId: q.pub.sessionId, trackName: TRACK })) })));
      } catch (e) {
        if (!stale(p, pid, epoch)) { discardSub(p); await save(); } // outcome unknown: replace the connection
        throw e;
      }
      if (stale(p, pid, epoch)) failStale();
      for (const t of res.tracks) {
        const from = asked.get(t.sessionId);
        if (from && t.mid != null) p.sub.mids[from] = { mid: String(t.mid), from: t.sessionId };
      }
      const failed = res.failed.map((f) => asked.get(f.sessionId)).filter(Boolean); // not sending yet etc.: the next sync retries
      if (res.requiresImmediateRenegotiation && res.sessionDescription?.type === 'offer') {
        await save();
        return { reset, sdp: res.sessionDescription.sdp, token, tracks: mapping(), failed };
      }
      p.sub.lease = null;
      await save();
      return { reset, sdp: null, token: null, tracks: mapping(), failed };
    },

    /** The browser's answer to the offer `sync` returned. A wrong or old token is rejected: answers can never be replayed. */
    async syncAnswer(pid, { connectionId, epoch, token, sdp }) {
      need();
      await ready();
      const p = own(pid, connectionId, epoch);
      sdp = str(sdp, MAX_SDP, 'sdp');
      const sub = p.sub;
      if (!sub?.lease || sub.lease.token !== token) fail(409, 'Phiên kết nối âm thanh đã cũ', { code: 'VOICE_STALE_ANSWER' });
      try {
        await queue.run(sub.sessionId, () => sfuCall(() => sfu.renegotiate(sub.sessionId, sdp)));
      } catch (e) {
        if (!stale(p, pid, epoch) && p.sub === sub) { discardSub(p); await save(); }
        throw e;
      }
      if (stale(p, pid, epoch) || p.sub !== sub) failStale();
      sub.lease = null;
      await save();
      return { ok: true };
    },

    /** Idempotent. A leave from an old connection is ignored so a closing old tab cannot remove the new one. */
    async leave(pid, { connectionId, epoch } = {}) {
      await ready();
      const p = st.participants[pid];
      if (!p) return { ok: true };
      if (connectionId !== undefined && (p.connectionId !== connectionId || p.epoch !== epoch)) return { ok: true, ignored: true };
      dropSync(pid, 'left');
      await save(); defer(flush());
      return { ok: true };
    },

    /** Session ended / voice switched off: everyone out, every publication closed. */
    async closeAll(reason = 'closed') {
      await ready();
      for (const pid of Object.keys(st.participants)) dropSync(pid, reason);
      await save(); defer(flush());
    },

    /** Heartbeat expiry and cleanup retries. The Room calls it from the DO alarm. */
    async onAlarm() {
      await ready();
      const t = now();
      for (const p of Object.values(st.participants)) {
        if (p.connected && t - p.lastBeatAt >= heartbeatMs) {
          p.connected = false; p.offlineAt = t;
          withdraw(p); discardSub(p);
          bump({ ev: 'updated', pid: p.pid });
        } else if (!p.connected && t - p.offlineAt >= 2 * heartbeatMs) dropSync(p.pid, 'timeout');
      }
      await save();
      await flush();
    },

    /** Earliest time the alarm must fire (heartbeat expiry, grace end, cleanup retry), or null. */
    async nextAlarmAt() {
      await ready();
      const at = [];
      for (const p of Object.values(st.participants)) at.push(p.connected ? p.lastBeatAt + heartbeatMs : p.offlineAt + 2 * heartbeatMs);
      for (const c of st.cleanup) at.push(c.nextAt);
      return at.length ? Math.min(...at) : null;
    },
  };
}
