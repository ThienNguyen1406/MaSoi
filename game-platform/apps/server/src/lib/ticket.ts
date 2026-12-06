import type { TicketClaims } from '@gp/shared';

/** Join tickets: base64url(JSON claims) + '.' + base64url(HMAC-SHA256). TTL 60s. Single-use is enforced by the DO (jti). */
export const TICKET_TTL_SECONDS = 60;

const enc = new TextEncoder();
const b64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const fromB64url = (s: string): Uint8Array =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

async function key(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signTicket(secret: string, claims: Omit<TicketClaims, 'iss' | 'aud' | 'jti' | 'exp'>, nowMs = Date.now()): Promise<string> {
  const full: TicketClaims = { iss: 'gp-api', aud: 'gameroom', jti: crypto.randomUUID(), exp: Math.floor(nowMs / 1000) + TICKET_TTL_SECONDS, ...claims };
  const body = b64url(enc.encode(JSON.stringify(full)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await key(secret), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

/** Returns claims if signature, iss, aud, exp and room binding are valid; otherwise null. Replay (jti) is the caller's job. */
export async function verifyTicket(secret: string, ticket: string, roomId: string, nowMs = Date.now()): Promise<TicketClaims | null> {
  const [body, sig] = ticket.split('.');
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await key(secret), fromB64url(sig), enc.encode(body));
    if (!ok) return null;
    const c = JSON.parse(new TextDecoder().decode(fromB64url(body))) as TicketClaims;
    if (c.iss !== 'gp-api' || c.aud !== 'gameroom' || c.room !== roomId || typeof c.sub !== 'string') return null;
    if (c.exp * 1000 < nowMs) return null;
    return c;
  } catch {
    return null;
  }
}
