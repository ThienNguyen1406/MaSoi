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

// → { r:'gm' } | { r:'assist' } (assistant GM, Game tab only) | { r:'player', player } | null. Locked or deleted players count as logged out.
export async function getAuth(req, env) {
  const p = await readPayload(req, env);
  if (p?.r === 'gm') return { r: 'gm' };
  // assistant: valid only while the password it logged in with is current (v = that password's updated_at, 0 = env secret)
  if (p?.r === 'assist') return (p.v || 0) === ((await assistPassword(env))?.updated_at || 0) ? { r: 'assist' } : null;
  if (p?.r === 'player' && Number.isInteger(p.id)) {
    const player = await getPlayer(env, p.id);
    if (player && !player.locked) return { r: 'player', player };
  }
  return null;
}

// ---------- assistant GM password (set from the GM page; falls back to the ASSIST_PASSWORD secret) ----------
/** The stored assistant password row { value: hash, updated_at } or null (none set yet, or the settings table is missing). */
export async function assistPassword(env) {
  try { return await env.DB.prepare("SELECT value, updated_at FROM settings WHERE key = 'assist_password'").first(); }
  catch { return null; }
}

const PBKDF2_ITER = 100000; // Workers caps PBKDF2 at 100k iterations
async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
}
/** "pbkdf2$<iterations>$<salt>$<hash>" (base64url). */
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${PBKDF2_ITER}$${b64u(salt)}$${b64u(await pbkdf2(password, salt, PBKDF2_ITER))}`;
}
export async function verifyPassword(password, stored) {
  const [kind, iter, salt, hash] = String(stored ?? '').split('$');
  if (kind !== 'pbkdf2' || !+iter || !salt || !hash) return false;
  try { return await sameSecret(b64u(await pbkdf2(password, unb64u(salt), +iter)), hash); } catch { return false; }
}

// Constant-time string compare (hash first so lengths don't leak).
export async function sameSecret(a, b) {
  const [x, y] = (await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(String(s ?? '')))))).map((d) => new Uint8Array(d));
  let diff = 0; // XOR every byte of the two 32-byte digests: same time whatever matches (crypto.subtle.timingSafeEqual is Workers-only)
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
