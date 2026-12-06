import { describe, expect, it } from 'vitest';
import { adminUserQuery, banBody, createRoomBody, registerBody, reportBody } from './schemas';

describe('schemas', () => {
  it('register', () => {
    expect(registerBody.safeParse({ username: 'abc_1', password: '12345678', displayName: ' An ' }).data?.displayName).toBe('An');
    for (const username of ['ab', 'a'.repeat(21), 'bad-name', 'tên']) expect(registerBody.safeParse({ username, password: '12345678', displayName: 'x' }).success).toBe(false);
    expect(registerBody.safeParse({ username: 'abc', password: '1234567', displayName: 'x' }).success).toBe(false);
    expect(registerBody.safeParse({ username: 'abc', password: 'x'.repeat(129), displayName: 'x' }).success).toBe(false);
    expect(registerBody.safeParse({ username: 'abc', password: '12345678', displayName: 'x', email: 'nope' }).success).toBe(false);
    expect(registerBody.safeParse({ username: 'abc', password: '12345678', displayName: 'x'.repeat(31) }).success).toBe(false);
  });
  it('create room defaults settings', () => {
    expect(createRoomBody.parse({ gameCode: 'uno', visibility: 'PUBLIC', maxPlayers: 4 }).settings).toEqual({});
    expect(createRoomBody.safeParse({ gameCode: 'uno', visibility: 'SECRET', maxPlayers: 4 }).success).toBe(false);
    expect(createRoomBody.safeParse({ gameCode: 'uno', visibility: 'PUBLIC', maxPlayers: 2.5 }).success).toBe(false);
  });
  it('report + ban', () => {
    expect(reportBody.safeParse({ category: 'SPAM', description: 'x'.repeat(501) }).success).toBe(false);
    expect(reportBody.safeParse({ category: 'LOL' }).success).toBe(false);
    expect(banBody.safeParse({ reason: 'spam', days: 0 }).success).toBe(false);
    expect(banBody.safeParse({ reason: 'spam' }).success).toBe(true);
  });
  it('admin user search', () => {
    expect(adminUserQuery.parse('  an ')).toBe('an');
    expect(adminUserQuery.parse(undefined)).toBeUndefined();
    expect(adminUserQuery.safeParse('   ').success).toBe(false);
    expect(adminUserQuery.safeParse('x'.repeat(31)).success).toBe(false);
  });
});
