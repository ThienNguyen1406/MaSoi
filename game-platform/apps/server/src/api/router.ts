/** /api/v1 entry: CORS, CSRF, body limit + zod, session, rate limit, error envelope, security headers. */
import type { Env } from '../env';
import { loadSession, requireAdmin, requireUser } from '../lib/auth';
import { errorResponse, fail, json } from '../lib/http';
import { purgeExpired, rateLimit } from '../lib/rate-limit';
import { sessionCookie } from '../lib/session';
import { adminRoutes } from './admin';
import { authRoutes } from './auth';
import { competitionRoutes } from './competition';
import { friendRoutes } from './friends';
import { profileRoutes } from './profile';
import { matchRoute, readJsonBody, validate, type Ctx, type Route } from './core';
import { roomRoutes } from './rooms';
import { socialRoutes } from './social';
import { userRoutes } from './users';
import { socialMeRoutes } from './social-me';
import { walletRoutes } from './wallet';

const PREFIX = '/api/v1';
const USER_WRITE_LIMIT = 60;
const STATE_CHANGING = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

export const routes: Route[] = [
  ...authRoutes,
  ...profileRoutes,
  ...roomRoutes,
  ...socialRoutes,
  ...socialMeRoutes,
  ...competitionRoutes,
  ...walletRoutes,
  ...friendRoutes,
  ...userRoutes,
  ...adminRoutes,
];

export const allowedOrigin = (env: Env, origin: string | null): string | null =>
  origin && env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).includes(origin) ? origin : null;

function finish(res: Response, req: Request, env: Env, requestId: string, cookie?: string): Response {
  const out = new Response(res.body, res); // copy: DO/fetch responses have immutable headers
  const h = out.headers;
  h.set('x-request-id', requestId);
  h.set('x-content-type-options', 'nosniff');
  h.set('x-frame-options', 'DENY');
  h.set('referrer-policy', 'no-referrer');
  const origin = allowedOrigin(env, req.headers.get('origin'));
  if (origin) {
    h.set('access-control-allow-origin', origin);
    h.set('access-control-allow-credentials', 'true');
    h.set('access-control-expose-headers', 'x-request-id');
  }
  h.append('vary', 'Origin');
  if (cookie && !h.has('set-cookie')) h.append('set-cookie', cookie);
  return out;
}

export async function handleApi(req: Request, env: Env, ctx: ExecutionContext, requestId: string): Promise<Response> {
  let cookie: string | undefined;
  try {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') {
      const headers: Record<string, string> = {};
      if (allowedOrigin(env, req.headers.get('origin'))) {
        headers['access-control-allow-methods'] = 'GET, POST, PATCH, DELETE, OPTIONS';
        headers['access-control-allow-headers'] = 'content-type, x-gp-csrf, x-request-id';
        headers['access-control-max-age'] = '600';
      }
      return finish(new Response(null, { status: 204, headers }), req, env, requestId);
    }

    const m = matchRoute(routes, req.method, url.pathname.slice(PREFIX.length));
    if (m === 'METHOD') fail(405, 'METHOD_NOT_ALLOWED', 'Phương thức không được hỗ trợ');
    if (!m) fail(404, 'NOT_FOUND', 'Không tìm thấy');
    const { route, params } = m as Exclude<typeof m, 'METHOD' | null>;

    // SameSite=Lax cookie + a custom header (forces a CORS preflight cross-origin) = CSRF protection.
    const writes = STATE_CHANGING.has(req.method);
    if (writes && req.headers.get('x-gp-csrf') !== '1') fail(403, 'CSRF', 'Thiếu header chống CSRF');

    const now = Date.now();
    const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
    const body = route.body ? validate(route.body, await readJsonBody(req)) : undefined;

    if (route.ipLimit) await rateLimit(env.DB, `ip:${route.method}:${route.pattern.source}`, ip, route.ipLimit, 60_000, now);

    const session = route.auth === 'none' ? null : await loadSession(env, req, now);
    const user = session?.user ?? null;
    if (route.auth === 'user') requireUser(user);
    if (route.auth === 'admin') requireAdmin(user);
    if (session?.renewed) cookie = sessionCookie(session.token, url.protocol === 'https:');

    if (writes && user && !route.ipLimit) await rateLimit(env.DB, 'u', user.id, USER_WRITE_LIMIT, 60_000, now);
    if (writes && Math.random() < 0.02) ctx.waitUntil(purgeExpired(env.DB, now));

    const c: Ctx = { req, env, exec: ctx, requestId, url, params, body, ip, now, secure: url.protocol === 'https:', user };
    const out = await route.handler(c);
    return finish(out instanceof Response ? out : json(out), req, env, requestId, cookie);
  } catch (err) {
    return finish(errorResponse(err, requestId), req, env, requestId, cookie);
  }
}
