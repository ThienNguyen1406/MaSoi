// fetch wrapper + realtime WebSocket.
import { toast } from './ui.js';

let unauthorized = null;
let pin = null; // this game's 3-digit code, memory only: a reload asks for it again
/** Code sent as X-Pin so the server shows the player's role. */
export function setPin(p) { pin = p; }
/** Called on any 401 (session expired, player locked/deleted). */
export function onUnauthorized(fn) { unauthorized = fn; }

/** api('/player/state'), api('/gm/roles', {method:'POST', body}). Throws Error{status, code, data}; toasts unless quiet. */
export async function api(path, { method = 'GET', body, quiet = false } = {}) {
  let res, data = null;
  try {
    res = await fetch('/api' + path, {
      method,
      credentials: 'same-origin',
      headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(pin && { 'X-Pin': pin }) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    const err = new Error('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.');
    if (!quiet) toast(err.message, 'error');
    throw err;
  }
  if ((res.headers.get('content-type') || '').includes('json')) data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error || `Lỗi máy chủ (${res.status})`);
    Object.assign(err, { status: res.status, code: data?.code, data });
    if (res.status === 401 && unauthorized && !path.endsWith('/login')) unauthorized();
    else if (!quiet) toast(err.message, 'error', 5000);
    throw err;
  }
  return data;
}

/** Wrap an async fn so overlapping calls collapse into one extra run. */
export function coalesce(fn) {
  let running = null, again = false;
  return function run() {
    if (running) { again = true; return running; }
    running = (async () => {
      try { do { again = false; await fn(); } while (again); }
      finally { running = null; }
    })();
    return running;
  };
}

/**
 * connectWs(onMessage, onStatus): pings every 30s, reconnects with backoff.
 * After a reconnect it emits {type:'reconnected'} so the page refetches what it missed.
 */
export function connectWs(onMessage, onStatus = () => {}) {
  let ws, ping, timer, retry = 0, stopped = false, everOpen = false;
  const open = () => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => {
      const missed = everOpen || retry > 0;
      everOpen = true; retry = 0; onStatus(true);
      ping = setInterval(() => { try { ws.send('ping'); } catch { /* closing */ } }, 30000);
      if (missed) onMessage({ type: 'reconnected' });
    };
    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      let m; try { m = JSON.parse(e.data); } catch { return; }
      onMessage(m);
    };
    ws.onclose = () => {
      clearInterval(ping); onStatus(false);
      if (!stopped) timer = setTimeout(open, Math.min(30000, 1000 * 2 ** retry++) + Math.random() * 500);
    };
    ws.onerror = () => { try { ws.close(); } catch { /* already closed */ } };
  };
  open();
  return { close() { stopped = true; clearTimeout(timer); clearInterval(ping); try { ws.close(); } catch { /* ignore */ } } };
}
