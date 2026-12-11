import { beforeEach, describe, expect, it } from 'vitest';
import { acceptFriend, listFriends, removeFriend, requestFriend } from './friends';
import { testDb } from './test-db';

let db: D1Database;
beforeEach(() => {
  ({ db } = testDb(
    `CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT COLLATE NOCASE, account_type TEXT, deleted_at INTEGER);
     CREATE TABLE user_profiles (user_id TEXT, display_name TEXT, avatar_key TEXT);
     INSERT INTO users VALUES ('u1', 'an', 'REGISTERED', NULL), ('u2', 'binh', 'REGISTERED', NULL), ('u3', 'khach', 'GUEST', NULL)`,
    '0011_friendships.sql',
    '0015_user_blocks.sql',
  ));
});

describe('friends', () => {
  it('request, accept, remove', async () => {
    await requestFriend(db, 'u1', 'BINH', 1);
    await requestFriend(db, 'u1', 'binh', 2); // repeat: still pending
    expect((await listFriends(db, 'u1')).outgoing).toHaveLength(1);
    expect((await listFriends(db, 'u2')).incoming[0]).toMatchObject({ userId: 'u1' });
    await expect(acceptFriend(db, 'u1', 'u2', 3)).rejects.toMatchObject({ code: 'REQUEST_NOT_FOUND' }); // cannot accept your own
    await acceptFriend(db, 'u2', 'u1', 4);
    expect((await listFriends(db, 'u1')).friends).toHaveLength(1);
    await removeFriend(db, 'u2', 'u1');
    expect((await listFriends(db, 'u1')).friends).toHaveLength(0);
  });

  it('a crossing request accepts', async () => {
    await requestFriend(db, 'u1', 'binh', 1);
    await requestFriend(db, 'u2', 'an', 2);
    expect((await listFriends(db, 'u1')).friends).toHaveLength(1);
  });

  it('rejects self, guests and unknown names', async () => {
    await expect(requestFriend(db, 'u1', 'an', 1)).rejects.toMatchObject({ code: 'SELF' });
    await expect(requestFriend(db, 'u1', 'khach', 1)).rejects.toMatchObject({ code: 'USER_NOT_FOUND' });
    await expect(requestFriend(db, 'u1', 'ai', 1)).rejects.toMatchObject({ code: 'USER_NOT_FOUND' });
  });
});
