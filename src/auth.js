// Signed cookie `ms_auth` = base64url(JSON payload).base64url(HMAC-SHA256).
import { getPlayer } from './game.js';

const COOKIE = 'ms_auth';
const MAX_AGE = 30 * 24 * 3600;
const enc = new TextEncoder();

const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

function hmacKey(env) {
  if (!env.AUTH_SECRET) throw new Error('AUTH_SECRET is not set');
  return crypto.subtle.importKey('raw', enc.encode(env.AUTH_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function authCookie(env, payload, url) {
  // exp bounds the lifetime of a leaked cookie to the same 30 days as Max-Age.
  const p = b64u(enc.encode(JSON.stringify({ ...payload, exp: Date.now() + MAX_AGE * 1000 })));
  const sig = b64u(await crypto.subtle.sign('HMAC', await hmacKey(env), enc.encode(p)));
  return `${COOKIE}=${p}.${sig}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${MAX_AGE}${secure(url)}`;
}
export const clearCookie = (url) => `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure(url)}`;
const secure = (url) => (new URL(url).protocol === 'https:' ? '; Secure' : '');

async function readPayload(req, env) {
  const m = (req.headers.get('Cookie') || '').match(/(?:^|;\s*)ms_auth=([\w-]+)\.([\w-]+)/);
  if (!m) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(env), unb64u(m[2]), enc.encode(m[1]));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(unb64u(m[1])));
    return p.exp > Date.now() ? p : null;
  } catch {
    return null;
  }
}

// → { r:'gm' } | { r:'player', player } | null. Locked or deleted players count as logged out.
export async function getAuth(req, env) {
  const p = await readPayload(req, env);
  if (p?.r === 'gm') return { r: 'gm' };
  if (p?.r === 'player' && Number.isInteger(p.id)) {
    const player = await getPlayer(env, p.id);
    if (player && !player.locked) return { r: 'player', player };
  }
  return null;
}

// Constant-time string compare (hash first so lengths don't leak).
export async function sameSecret(a, b) {
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(String(s ?? '')))));
  return crypto.subtle.timingSafeEqual(x, y);
}
