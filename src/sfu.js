// Cloudflare Realtime SFU: the only module that knows the Connection API (https://developers.cloudflare.com/realtime/sfu/api/).
// Request/response fields follow https://developers.cloudflare.com/realtime/static/realtime-api-2024-05-21.yaml.
// The App Secret lives only in Worker secrets and in this closure: it never reaches logs, errors or the browser.

const BASE = 'https://rtc.live.cloudflare.com/v1';
const ID = /^[A-Za-z0-9_-]{1,128}$/; // session ids come from our own storage, but never build a URL from unchecked text
const MAX_TRACKS_PER_REQUEST = 64; // documented limit of tracks/new

export class SfuError extends Error {
  constructor(code, { status = 0, retryable = false, sfuCode } = {}) {
    super(`Dịch vụ voice gặp lỗi (${code})`); // no provider text: it could echo request data
    this.name = 'SfuError';
    this.code = code; this.status = status; this.retryable = retryable; this.sfuCode = sfuCode;
  }
}

// Public `errorCode` values (docs: observability/error-codes) -> [stable app code, safe to retry]
const BY_CODE = {
  unauthorized: ['SFU_UNAUTHORIZED'],
  not_found: ['SFU_APP_NOT_FOUND'],
  decoding_error: ['SFU_BAD_REQUEST'],
  invalid_params: ['SFU_BAD_REQUEST'],
  payload_too_large: ['SFU_PAYLOAD_TOO_LARGE'],
  invalid_session_description: ['SFU_BAD_SDP'],
  not_found_track_error: ['SFU_TRACK_NOT_FOUND'],
  empty_track_error: ['SFU_TRACK_EMPTY'],
  close_track_error: ['SFU_TRACK_CLOSED'],
  retryable_transient_error: ['SFU_TRANSIENT', true],
  temporarily_unavailable_error: ['SFU_UNAVAILABLE', true],
  transport_unavailable_error: ['SFU_UNAVAILABLE', true],
  backend_error: ['SFU_INTERNAL'],
  internal_error: ['SFU_INTERNAL'],
};

export function mapError(status, sfuCode) {
  if (sfuCode === 'session_error') {
    const code = status === 410 ? 'SFU_SESSION_GONE' : status === 425 ? 'SFU_NOT_READY' : 'SFU_SESSION_ERROR';
    return new SfuError(code, { status, sfuCode });
  }
  const hit = BY_CODE[sfuCode];
  if (hit) return new SfuError(hit[0], { status, sfuCode, retryable: !!hit[1] });
  if (status === 401) return new SfuError('SFU_UNAUTHORIZED', { status });
  if (status === 406) return new SfuError('SFU_NEGOTIATION_CONFLICT', { status }); // overlapping mutations on one session
  if (status === 429 || status === 502 || status === 503 || status === 504) return new SfuError('SFU_UNAVAILABLE', { status, retryable: true });
  return new SfuError('SFU_INTERNAL', { status, sfuCode });
}

const checkId = (v) => { if (typeof v !== 'string' || !ID.test(v)) throw new SfuError('SFU_BAD_REQUEST'); return v; };

/** Returns null when voice is not configured (both secrets unset = voice off). */
export const sfuFromEnv = (env, deps) =>
  env.REALTIME_SFU_APP_ID && env.REALTIME_SFU_APP_SECRET
    ? createSfuClient({ appId: env.REALTIME_SFU_APP_ID, secret: env.REALTIME_SFU_APP_SECRET, ...deps })
    : null;

export function createSfuClient({ appId, secret, fetch: fetchFn = globalThis.fetch, timeoutMs = 8000, retries = 2, backoffMs = 200, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  if (!ID.test(appId ?? '') || !secret) throw new Error('SFU app id/secret missing');
  const app = `/apps/${appId}`;

  async function call(method, path, body) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let res, raw;
    try {
      res = await fetchFn(BASE + path, {
        method, signal: ctl.signal,
        headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      raw = await res.text(); // still under the timer
    } catch {
      throw new SfuError('SFU_UNAVAILABLE', { retryable: true }); // timeout or network; the cause is dropped on purpose
    } finally {
      clearTimeout(timer);
    }
    let data = null;
    try { data = JSON.parse(raw); } catch { /* handled below */ }
    if (!res.ok) throw mapError(res.status, data?.errorCode);
    if (data === null || typeof data !== 'object') throw new SfuError('SFU_INTERNAL', { status: res.status });
    if (data.errorCode) throw mapError(res.status, data.errorCode); // a 200 can still carry a request-level error
    return data;
  }

  // Only for idempotent calls. tracks/new, sessions/new and renegotiate are NEVER retried: a lost response leaves
  // the outcome unknown and a repeat can allocate duplicates or fail (docs: negotiation#retry-and-reconnect).
  async function idempotent(fn) {
    for (let attempt = 0; ; attempt++) {
      try { return await fn(); } catch (e) {
        if (!(e instanceof SfuError) || !e.retryable || attempt >= retries) throw e;
        await sleep(backoffMs * 2 ** attempt);
      }
    }
  }

  return {
    async createSession() {
      const data = await call('POST', `${app}/sessions/new`);
      return { sessionId: checkId(data.sessionId) };
    },

    /**
     * Publish (`location:'local'` + offer in sessionDescription) or subscribe (`location:'remote'`, no offer).
     * Returns `{ requiresImmediateRenegotiation, sessionDescription, tracks, failed }`: HTTP 200 may hold failed items,
     * so successful allocations are kept in `tracks` and failures are listed in `failed` for the caller to reconcile.
     */
    async newTracks(sessionId, { sessionDescription, tracks }) {
      checkId(sessionId);
      if (!Array.isArray(tracks) || !tracks.length || tracks.length > MAX_TRACKS_PER_REQUEST) throw new SfuError('SFU_BAD_REQUEST');
      if (new Set(tracks.map((t) => t.location)).size !== 1) throw new SfuError('SFU_BAD_REQUEST'); // all local or all remote
      const data = await call('POST', `${app}/sessions/${sessionId}/tracks/new`, sessionDescription ? { sessionDescription, tracks } : { tracks });
      const ok = [], failed = [];
      for (const t of data.tracks ?? []) {
        if (!t.errorCode) ok.push(t);
        else failed.push({ sessionId: t.sessionId, trackName: t.trackName, mid: t.mid, code: mapError(0, t.errorCode).code, sfuCode: t.errorCode });
      }
      return { requiresImmediateRenegotiation: !!data.requiresImmediateRenegotiation, sessionDescription: data.sessionDescription ?? null, tracks: ok, failed };
    },

    /** Submits the endpoint's answer to an SFU offer. The caller must finish this before the next mutation on the session. */
    async renegotiate(sessionId, answerSdp) {
      checkId(sessionId);
      if (typeof answerSdp !== 'string' || !answerSdp) throw new SfuError('SFU_BAD_SDP');
      await call('PUT', `${app}/sessions/${sessionId}/renegotiate`, { sessionDescription: { type: 'answer', sdp: answerSdp } });
      return {};
    },

    /**
     * Forced close (no SDP): `{ closed, alreadyClosed, failed:[{mid, code}] }`. Never throws for provider failures:
     * what could not be closed stays in `failed` so the caller keeps it in its cleanup queue. Retries only what is
     * transient, and treats mids missing from the response as unresolved.
     */
    async closeTracks(sessionId, mids) {
      checkId(sessionId);
      let pending = [...new Set((mids ?? []).map(String))].filter(Boolean);
      const closed = [], alreadyClosed = [], lastCode = new Map(), failed = [];
      for (let attempt = 0; pending.length; attempt++) {
        let data;
        try {
          data = await call('PUT', `${app}/sessions/${sessionId}/tracks/close`, { tracks: pending.map((mid) => ({ mid })), force: true });
        } catch (e) {
          const code = e instanceof SfuError ? e.code : 'SFU_INTERNAL';
          if (e instanceof SfuError && e.retryable && attempt < retries) { await sleep(backoffMs * 2 ** attempt); continue; }
          for (const mid of pending) failed.push({ mid, code });
          return { closed, alreadyClosed, failed };
        }
        const byMid = new Map((data.tracks ?? []).map((t) => [String(t.mid), t]));
        const next = [];
        for (const mid of pending) {
          const r = byMid.get(mid);
          if (!r) { lastCode.set(mid, 'SFU_TRACK_UNREPORTED'); next.push(mid); } // unreported: keep pending
          else if (!r.errorCode) closed.push(mid);
          else if (r.errorCode === 'close_track_error') alreadyClosed.push(mid);
          else {
            const e = mapError(0, r.errorCode);
            lastCode.set(mid, e.code);
            if (e.retryable) next.push(mid); else failed.push({ mid, code: e.code });
          }
        }
        pending = next;
        if (!pending.length) break;
        if (attempt >= retries) { for (const mid of pending) failed.push({ mid, code: lastCode.get(mid) }); break; }
        await sleep(backoffMs * 2 ** attempt);
      }
      return { closed, alreadyClosed, failed };
    },

    /** Resource state only (no SDP): tracks by `mid` with `status` active|inactive. */
    getSession: (sessionId) =>
      idempotent(async () => {
        const data = await call('GET', `${app}/sessions/${checkId(sessionId)}`);
        return { tracks: data.tracks ?? [], dataChannels: data.dataChannels ?? [] };
      }),
  };
}

/**
 * One lane per SFU session: tasks run strictly one after another (Cloudflare requires a mutation, including its
 * SDP exchange, to finish before the next one on the same session; overlap gives HTTP 406). Different keys run
 * in parallel. A failed task does not block the next. `cancel(key)` rejects tasks still waiting (not the running one).
 */
export function createSessionQueue() {
  const lanes = new Map();
  return {
    run(key, fn) {
      let lane = lanes.get(key);
      if (!lane) lanes.set(key, (lane = { tail: Promise.resolve(), pending: 0, gen: 0 }));
      const gen = lane.gen;
      lane.pending++;
      const p = lane.tail.then(() => {
        if (gen !== lane.gen) throw new SfuError('SFU_QUEUE_CANCELLED');
        return fn();
      });
      lane.tail = p.catch(() => {});
      const done = () => { if (--lane.pending === 0 && lanes.get(key) === lane) lanes.delete(key); };
      p.then(done, done);
      return p;
    },
    cancel(key) { const lane = lanes.get(key); if (lane) lane.gen++; },
    get size() { return lanes.size; },
  };
}
