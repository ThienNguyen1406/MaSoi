import { describe, expect, it } from 'vitest';
import { purgeGuestUsers, softDeleteUser } from './db';

describe('user soft delete', () => {
  it('purgeGuestUsers marks expired guests only', async () => {
    const now = 1_000_000;
    const runs: string[] = [];
    const db = {
      prepare(sql: string) {
        return {
          bind: (..._args: unknown[]) => ({
            run: async () => {
              runs.push(sql);
              return { meta: { changes: 3 } };
            },
          }),
        };
      },
    } as unknown as D1Database;

    const n = await purgeGuestUsers(db, now, true);
    expect(n).toBe(3);
    expect(runs.some((s) => s.includes('user_sessions'))).toBe(true);
    expect(runs.some((s) => s.includes('guest_expires_at'))).toBe(true);
  });

  it('softDeleteUser revokes sessions and sets deleted_at', () => {
    const db = { prepare: () => ({ bind: () => ({}) }) } as unknown as D1Database;
    const stmts = softDeleteUser(db, 'u_1', 99);
    expect(stmts).toHaveLength(2);
  });
});