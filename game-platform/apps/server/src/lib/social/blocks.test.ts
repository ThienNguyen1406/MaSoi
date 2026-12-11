import { beforeEach, describe, expect, it } from 'vitest';
import { requestFriend } from '../friends';
import { testDb } from '../test-db';
import { blockUser, blockedPair } from './blocks';

let db: D1Database;
beforeEach(() => {
  ({ db } = testDb(
    `CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT COLLATE NOCASE, account_type TEXT, deleted_at INTEGER);
     CREATE TABLE user_profiles (user_id TEXT, display_name TEXT, avatar_key TEXT);
     INSERT INTO users VALUES ('u1', 'an', 'REGISTERED', NULL), ('u2', 'binh', 'REGISTERED', NULL)`,
    '0011_friendships.sql',
    '0015_user_blocks.sql',
  ));
});

describe('blocks', () => {
  it('blocks friend requests both ways', async () => {
    await blockUser(db, 'u1', 'u2', 1);
    expect(await blockedPair(db, 'u1', 'u2')).toBe(true);
    await expect(requestFriend(db, 'u1', 'binh', 2)).rejects.toMatchObject({ code: 'BLOCKED' });
    await expect(requestFriend(db, 'u2', 'an', 2)).rejects.toMatchObject({ code: 'BLOCKED' });
  });
});