import { describe, expect, it } from 'vitest';
import { hashPassword, timingSafeEqual, verifyPassword } from './password';

describe('password', () => {
  it('hashes in the documented format and verifies', async () => {
    const h = await hashPassword('correct horse', 1000);
    expect(h).toMatch(/^pbkdf2\$1000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(await verifyPassword('correct horse', h)).toBe(true);
    expect(await verifyPassword('wrong horse', h)).toBe(false);
  });
  it('uses a fresh salt each time', async () => {
    expect(await hashPassword('x', 1000)).not.toBe(await hashPassword('x', 1000));
  });
  it('defaults to 100000 iterations', async () => {
    expect((await hashPassword('x')).split('$')[1]).toBe('100000');
  });
  it('rejects malformed or over-limit hashes', async () => {
    for (const bad of ['', 'bcrypt$1$a$b', 'pbkdf2$abc$a$b', 'pbkdf2$999999999$AAAA$AAAA', 'pbkdf2$1000$!!$!!']) expect(await verifyPassword('x', bad)).toBe(false);
  });
  it('timingSafeEqual', () => {
    expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
    expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
    expect(timingSafeEqual(new Uint8Array([1]), new Uint8Array([1, 2]))).toBe(false);
  });
});
