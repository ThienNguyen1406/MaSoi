/** Tiny router primitives: route table, path matching, request context, body parsing. */
import type { z } from 'zod';
import type { Env } from '../env';
import type { SessionUser } from '../lib/db';
import { fail, json } from '../lib/http';

export const MAX_BODY_BYTES = 16 * 1024;

export interface Ctx<B = unknown> {
  req: Request;
  env: Env;
  exec: ExecutionContext;
  requestId: string;
  url: URL;
  params: Record<string, string>;
  body: B;
  ip: string;
  now: number;
  /** https request -> cookies get `Secure`. */
  secure: boolean;
  user: SessionUser | null;
}

export type Auth = 'none' | 'optional' | 'user' | 'admin';
export interface Route {
  method: string;
  pattern: RegExp;
  keys: string[];
  auth: Auth;
  body?: z.ZodType;
  /** Per-IP limit per minute (auth endpoints, code lookup). Other writes get the per-user limit. */
  ipLimit?: number;
  handler: (c: Ctx<any>) => Promise<Response | object>;
}

export function route<S extends z.ZodType | undefined = undefined>(
  method: string,
  path: string,
  opts: { auth: Auth; body?: S; ipLimit?: number },
  handler: (c: Ctx<S extends z.ZodType ? z.output<S> : undefined>) => Promise<Response | object>,
): Route {
  const keys: string[] = [];
  const src = path.replace(/:(\w+)/g, (_, k: string) => (keys.push(k), '([A-Za-z0-9_-]{1,64})'));
  return { method, pattern: new RegExp(`^${src}$`), keys, auth: opts.auth, body: opts.body, ipLimit: opts.ipLimit, handler };
}

/** Returns the matching route, 'METHOD' when the path exists under another method, or null. */
export function matchRoute(routes: Route[], method: string, path: string): { route: Route; params: Record<string, string> } | 'METHOD' | null {
  let pathMatched = false;
  for (const r of routes) {
    const m = r.pattern.exec(path);
    if (!m) continue;
    if (r.method !== method) {
      pathMatched = true;
      continue;
    }
    return { route: r, params: Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]!])) };
  }
  return pathMatched ? 'METHOD' : null;
}

export async function readJsonBody(req: Request): Promise<unknown> {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) fail(413, 'PAYLOAD_TOO_LARGE', 'Dữ liệu quá lớn');
  const text = await req.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) fail(413, 'PAYLOAD_TOO_LARGE', 'Dữ liệu quá lớn');
  if (!text.trim()) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return fail(400, 'INVALID_JSON', 'JSON không hợp lệ');
  }
}

export function validate<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data);
  if (!r.success) fail(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', { issues: r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
  return (r as { data: z.output<S> }).data;
}

/** Keyset cursor `<epoch ms>:<id>`; none -> "after everything". */
export function parseCursor(raw: string | null): { t: number; id: string } {
  if (!raw) return { t: Number.MAX_SAFE_INTEGER, id: '' };
  const i = raw.indexOf(':');
  const t = Number(raw.slice(0, i));
  const id = raw.slice(i + 1);
  if (i < 1 || !Number.isSafeInteger(t) || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) fail(400, 'INVALID_CURSOR', 'Con trỏ phân trang không hợp lệ');
  return { t, id };
}

/** Takes `limit + 1` rows, returns `{ items, nextCursor }`. */
export function page<T extends Record<string, unknown>>(rows: T[], limit: number, tKey: keyof T, idKey: keyof T) {
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return { items, nextCursor: rows.length > limit && last ? `${last[tKey]}:${last[idKey]}` : null };
}

export const cached = (data: unknown, maxAge = 60, swr = 0): Response => {
  const res = json(data);
  const cc =
    swr > 0 ? `public, max-age=${maxAge}, stale-while-revalidate=${swr}` : `public, max-age=${maxAge}`;
  res.headers.set('cache-control', cc);
  return res;
};
