/** Opaque session tokens: 32 random bytes in cookie `gp_session`; D1 keeps only HMAC-SHA256(SESSION_SECRET, token). */
export const SESSION_COOKIE = 'gp_session';
export const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
/** Sliding expiry is pushed forward at most once per day per session (saves D1 writes). */
export const SESSION_RENEW_AFTER_MS = 24 * 3600 * 1000;

const enc = new TextEncoder();
const b64url = (b: Uint8Array): string => btoa(String.fromCharCode(...b)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export const newSessionToken = (): string => b64url(crypto.getRandomValues(new Uint8Array(32)));

export async function hashSessionToken(secret: string, token: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(token))));
}

export function readCookie(header: string | null, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null;
  }
  return null;
}

export function sessionCookie(token: string, secure: boolean, maxAgeSec = SESSION_TTL_MS / 1000): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`;
}

export const clearSessionCookie = (secure: boolean): string => sessionCookie('', secure, 0);
