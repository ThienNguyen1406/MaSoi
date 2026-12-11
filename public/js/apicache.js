// GET cache (memory + optional localStorage) for fast tab switches; mutations use api() directly.
import { api } from './api.js';
import { lsGet, lsSet } from './ui.js';

const mem = new Map();
const MAX_MEM = 48;

function lsKey(path) {
  return 'ms_api_' + path.replace(/[^a-z0-9]+/gi, '_').slice(0, 100);
}

function memGet(path, ttlMs) {
  const e = mem.get(path);
  if (!e || Date.now() > e.exp) {
    if (e) mem.delete(path);
    return null;
  }
  return e.data;
}

function memSet(path, data, ttlMs) {
  while (mem.size >= MAX_MEM) mem.delete(mem.keys().next().value);
  mem.set(path, { data, exp: Date.now() + ttlMs });
}

function readPersist(path, maxAgeMs) {
  try {
    const raw = lsGet(lsKey(path));
    if (!raw) return null;
    const { at, data } = JSON.parse(raw);
    if (Date.now() - at > maxAgeMs) return null;
    return data;
  } catch {
    return null;
  }
}

function writePersist(path, data) {
  try {
    lsSet(lsKey(path), JSON.stringify({ at: Date.now(), data }));
  } catch { /* private mode */ }
}

/** Cached GET; { fresh: true } always refetches. */
export async function apiGet(path, { ttlMs = 120_000, persist = false, fresh = false, quiet = true } = {}) {
  if (!fresh) {
    const hit = memGet(path, ttlMs);
    if (hit !== null) return hit;
    if (persist) {
      const saved = readPersist(path, ttlMs);
      if (saved !== null) {
        memSet(path, saved, ttlMs);
        return saved;
      }
    }
  }
  const data = await api(path, { quiet });
  memSet(path, data, ttlMs);
  if (persist) writePersist(path, data);
  return data;
}

/** Show cached data first (if any), then refresh from the network. */
export async function apiGetSWR(path, apply, { ttlMs = 120_000, persist = false, staleMs = 86400_000 } = {}) {
  let shown = false;
  const fromMem = memGet(path, ttlMs);
  if (fromMem !== null) {
    apply(fromMem, true);
    shown = true;
  } else if (persist) {
    const saved = readPersist(path, staleMs);
    if (saved !== null) {
      apply(saved, true);
      memSet(path, saved, ttlMs);
      shown = true;
    }
  }
  try {
    const data = await api(path, { quiet: true });
    memSet(path, data, ttlMs);
    if (persist) writePersist(path, data);
    apply(data, false);
  } catch (e) {
    if (!shown) throw e;
  }
}

export function cacheForget(path) {
  mem.delete(path);
  try { localStorage.removeItem(lsKey(path)); } catch { /* */ }
}

export function cacheForgetPrefix(prefix) {
  for (const k of [...mem.keys()]) if (k.startsWith(prefix)) mem.delete(k);
}