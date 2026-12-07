import type { Env } from './env';
import { handleApi } from './api/router';
import { errorResponse, newId } from './lib/http';
import { rscAssetPath } from './lib/rsc-path';

export { GameRoom } from './room/GameRoom';

const LONG_CACHE = 'public, max-age=31536000, immutable';

/** GameNest / Next chunks are content-hashed or deploy-busted; safe to cache at the edge. */
function cacheStaticAsset(req: Request, res: Response): Response {
  if (req.method !== 'GET' || res.status !== 200) return res;
  const p = new URL(req.url).pathname;
  const longCache =
    p.startsWith('/gamenest/') ||
    p.startsWith('/_next/static/') ||
    /\.(?:avif|gif|ico|jpe?g|png|svg|webp|woff2?)$/i.test(p);
  if (!longCache) return res;
  const h = new Headers(res.headers);
  if (!h.has('cache-control')) h.set('cache-control', LONG_CACHE);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

/** Entry: /api/v1/* -> API router, /ws/rooms/:roomId -> that room's GameRoom DO, everything else -> static web. */
export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const requestId = req.headers.get('x-request-id')?.slice(0, 64) || newId('req_');
    try {
      if (url.pathname.startsWith('/api/v1/')) return await handleApi(req, env, ctx, requestId);
      const ws = url.pathname.match(/^\/ws\/rooms\/([A-Za-z0-9_-]{1,64})$/);
      if (ws) return env.GAME_ROOM.get(env.GAME_ROOM.idFromName(ws[1]!)).fetch(req);
      const rsc = rscAssetPath(url.pathname);
      if (rsc) {
        url.pathname = rsc;
        return await env.ASSETS.fetch(new Request(url, req));
      }
      const res = await env.ASSETS.fetch(req);
      return cacheStaticAsset(req, res);
    } catch (err) {
      return errorResponse(err, requestId);
    }
  },
} satisfies ExportedHandler<Env>;
