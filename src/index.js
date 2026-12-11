import { getAuth } from './auth.js';
import { HttpError, json } from './game.js';
import { broadcast } from './realtime.js';
import { autoImport, retryFailed } from './sheets.js';
import { routes as publicRoutes } from './api/public.js';
import { routes as playerRoutes } from './api/player.js';
import { routes as voiceRoutes } from './api/voice.js';
import { routes as roomRoutes } from './api/room.js';
import { assistAllowed, routes as gmRoutes } from './api/gm.js';
import { edgeCacheable, edgeCacheResponse } from './edge-cache.js';

export { Room } from './room.js';

// Route patterns: ':name' params are always numeric ids.
const table = [...publicRoutes, ...playerRoutes, ...gmRoutes, ...voiceRoutes, ...roomRoutes].map(([method, path, fn]) =>
  [method, new RegExp('^' + path.replace(/:(\w+)/g, '(?<$1>\\d+)') + '$'), fn]);

async function handleWs(req, env) {
  if (req.headers.get('Upgrade') !== 'websocket') return json({ error: 'Cần kết nối WebSocket' }, 426);
  const auth = await getAuth(req, env);
  if (!auth) return json({ error: 'Chưa đăng nhập' }, 401);
  const headers = new Headers(req.headers);
  headers.set('X-Who', auth.r === 'player' ? `player:${auth.player.id}` : 'gm'); // the assistant GM gets the GM's notices too
  return env.ROOM.get(env.ROOM.idFromName('room')).fetch(new Request(req, { headers }));
}

async function handle(req, env, ctx) {
  const url = new URL(req.url);
  if (url.pathname === '/ws') return handleWs(req, env);

  let pathMatched = false;
  for (const [method, re, fn] of table) {
    const m = url.pathname.match(re);
    if (!m) continue;
    pathMatched = true;
    if (method !== req.method) continue;

    const auth = await getAuth(req, env);
    if (url.pathname.startsWith('/api/gm/') && url.pathname !== '/api/gm/login' && auth?.r !== 'gm') {
      if (auth?.r !== 'assist') return json({ error: 'Cần đăng nhập quản trò' }, 401);
      if (!assistAllowed(req.method, url.pathname)) return json({ error: 'Quản trò phụ chỉ dùng được các chức năng của tab Game' }, 403);
    }
    if (url.pathname.startsWith('/api/player/') && auth?.r !== 'player') {
      return json({ error: 'Cần đăng nhập người chơi' }, 401);
    }
    if ((url.pathname.startsWith('/api/voice') || url.pathname.startsWith('/api/room')) && !auth) return json({ error: 'Cần đăng nhập' }, 401);
    let body = {};
    if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
      const raw = await req.text();
      try { body = raw ? JSON.parse(raw) : {}; } catch { return json({ error: 'JSON không hợp lệ' }, 400); }
      if (body === null || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'JSON không hợp lệ' }, 400);
    }
    const c = {
      req, env, ctx, url, body, auth, player: auth?.player,
      params: m.groups || {},
      // Side effects that must never fail or delay the request.
      bg: (p) => ctx.waitUntil(Promise.resolve(p).catch((e) => console.error('background task failed', e))),
      emit: (to, msg) => ctx.waitUntil(broadcast(env, to, msg)),
      changed: () => ctx.waitUntil(broadcast(env, 'all', { type: 'changed' })),
    };
    const res = await fn(c);
    const out = res instanceof Response ? res : json(res ?? null);
    if (edgeCacheable(req.method, url.pathname)) return edgeCacheResponse(req, ctx, out);
    return out;
  }
  return json({ error: pathMatched ? 'Phương thức không hỗ trợ' : 'Không tìm thấy' }, pathMatched ? 405 : 404);
}

export default {
  async fetch(req, env, ctx) {
    try {
      return await handle(req, env, ctx);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...e.extra }, e.status);
      const m = String(e?.message || e);
      if (m.includes('7500') || /daily row read limit/i.test(m))
        return json({ error: 'Cơ sở dữ liệu tạm hết hạn ngạch đọc (D1 free). Thử lại sau khoảng 7h sáng (VN), hoặc bật Workers trả phí trên Cloudflare.' }, 503);
      console.error(e);
      return json({ error: 'Lỗi máy chủ' }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    // shortcut: không refreshBoard mỗi 5p — tốn D1+Sheets; BXH refresh qua /api/board khi cache >60s
    ctx.waitUntil(retryFailed(env));
    ctx.waitUntil(autoImport(env).then((r) => console.log('autoImport', JSON.stringify(r))).catch((e) => console.error('autoImport', e)));
  },
};
