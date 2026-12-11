// Edge cache for read-only JSON APIs (shared across users; no cookies in the cache key).
const PATHS = new Set(['/api/board', '/api/hall', '/api/handbook', '/api/howto', '/api/rules', '/api/gm/dashboard']);
const CACHE_CONTROL = 'public, max-age=45, stale-while-revalidate=600';

export function edgeCacheable(method, pathname) {
  return method === 'GET' && PATHS.has(pathname);
}

/** Store a successful JSON response at the edge; later hits return in milliseconds. */
export async function edgeCacheResponse(req, ctx, res) {
  if (!res.ok) return res;
  const cache = caches.default;
  const key = new Request(new URL(req.url).origin + new URL(req.url).pathname, { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit;

  const headers = new Headers(res.headers);
  headers.set('Cache-Control', CACHE_CONTROL);
  const body = await res.arrayBuffer();
  const out = new Response(body, { status: res.status, headers });
  ctx.waitUntil(cache.put(key, out.clone()));
  return out;
}