/** PBKDF2-SHA256 via WebCrypto (docs/IMPLEMENTATION.md): `pbkdf2$<iterations>$<salt b64>$<hash b64>`. */
export const PBKDF2_ITERATIONS = 100_000; // Workers max

const enc = new TextEncoder();
const b64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b));
const fromB64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}

export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${iterations}$${b64(salt)}$${b64(await derive(password, salt, iterations))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, iter, salt, hash] = stored.split('$');
  const iterations = Number(iter);
  if (algo !== 'pbkdf2' || !salt || !hash || !Number.isInteger(iterations) || iterations < 1 || iterations > PBKDF2_ITERATIONS) return false;
  try {
    return timingSafeEqual(await derive(password, fromB64(salt), iterations), fromB64(hash));
  } catch {
    return false;
  }
}

/** Burn the same time as a real verify when the user does not exist (reduces username enumeration by timing). */
let dummy: Promise<string> | undefined;
export async function fakeVerify(password: string): Promise<false> {
  await verifyPassword(password, await (dummy ??= hashPassword('dummy-password')));
  return false;
}
