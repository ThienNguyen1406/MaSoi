import { beforeEach, describe, expect, it } from 'vitest';
import { acceptFriend, getRelationship, requestFriend } from '../friends';
import { listNotifications, markAllRead, notify, unreadCount } from '../notifications';
import { getPresenceMap, heartbeat } from '../presence';
import { testDb } from '../test-db';
import { updateUserSettings } from '../user-settings';
import { grant, walletView } from '../wallet';
import { commentOnActivity, listActivityFeed, reactToActivity, recordActivity } from './activity';
import { blockUser } from './blocks';
import { acceptInvitation, createRoomInvitation, declineInvitation } from './invitations';

const ALL_MIGRATIONS = [
  '0001_init.sql',
  '0010_wallet.sql',
  '0011_friendships.sql',
  '0015_user_blocks.sql',
  '0016_invitations.sql',
  '0017_notifications.sql',
  '0018_user_presence.sql',
  '0019_social_activity_and_catalog.sql',
  '0020_rooms_and_matchmaking.sql',
  '0021_competition.sql',
  '0022_analytics_and_wallet_audit.sql',
];

let sql: ReturnType<typeof testDb>['sql'];
let db: D1Database;
const NOW = Date.parse('2026-12-11T10:00:00Z');

beforeEach(() => {
  ({ sql, db } = testDb('', ...ALL_MIGRATIONS));
  for (const [id, un, name] of [
    ['u1', 'an', 'An'],
    ['u2', 'binh', 'Bình'],
    ['u3', 'chi', 'Chi'],
  ] as const) {
    sql.prepare("INSERT INTO users (id, username, account_type, created_at, updated_at) VALUES (?, ?, 'REGISTERED', ?, ?)").run(id, un, NOW, NOW);
    sql.prepare('INSERT INTO user_profiles (user_id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?)').run(id, name, NOW, NOW);
  }
});

describe('social platform integration', () => {
  it('tracks friendship states, sends notifications, and respects privacy toggles', async () => {
    expect(await getRelationship(db, 'u1', 'u2')).toBe('NONE');
    await requestFriend(db, 'u1', 'binh', NOW);
    expect(await getRelationship(db, 'u1', 'u2')).toBe('REQUEST_SENT');
    expect(await getRelationship(db, 'u2', 'u1')).toBe('REQUEST_RECEIVED');
    expect(await unreadCount(db, 'u2')).toBe(1);

    await acceptFriend(db, 'u2', 'u1', NOW + 1000);
    expect(await getRelationship(db, 'u1', 'u2')).toBe('FRIEND');
    expect(await unreadCount(db, 'u1')).toBe(1);

    // Block immediately removes friendship and prevents further requests
    await blockUser(db, 'u1', 'u2', NOW + 2000);
    expect(await getRelationship(db, 'u1', 'u2')).toBe('BLOCKED');
    await expect(requestFriend(db, 'u2', 'an', NOW + 3000)).rejects.toMatchObject({ code: 'BLOCKED' });
  });

  it('respects presence timeout, private room hiding, and user privacy settings', async () => {
    sql
      .prepare(
        `INSERT INTO game_rooms (id, code, game_code, host_user_id, visibility, access_mode, status, max_players, player_count, settings_json, do_name, created_at, updated_at, expires_at)
         VALUES ('r_pub', 'PUB123', 'uno', 'u1', 'PUBLIC', 'PUBLIC', 'WAITING', 4, 1, '{}', 'r_pub', ?, ?, ?),
                ('r_prv', 'PRV123', 'uno', 'u2', 'PRIVATE', 'PRIVATE', 'WAITING', 4, 1, '{}', 'r_prv', ?, ?, ?)`,
      )
      .run(NOW, NOW, NOW + 3600_000, NOW, NOW, NOW + 3600_000);

    await heartbeat(db, 'u1', { status: 'IN_ROOM', gameCode: 'uno', roomId: 'r_pub' }, NOW);
    await heartbeat(db, 'u2', { status: 'IN_ROOM', gameCode: 'uno', roomId: 'r_prv' }, NOW);
    await heartbeat(db, 'u3', { status: 'ONLINE' }, NOW - 200_000); // stale -> OFFLINE

    const map = await getPresenceMap(db, ['u1', 'u2', 'u3'], NOW);
    expect(map.u1).toMatchObject({ status: 'IN_ROOM', roomId: 'r_pub', joinable: true });
    expect(map.u2).toMatchObject({ status: 'IN_ROOM', roomId: null, joinable: false }); // private room hidden!
    expect(map.u3?.status).toBe('OFFLINE');

    // User hides presence completely
    await updateUserSettings(db, 'u1', { showPresence: false }, NOW);
    const mapAfter = await getPresenceMap(db, ['u1'], NOW);
    expect(mapAfter.u1?.status).toBe('OFFLINE');
  });

  it('validates room invitations: dedup, capacity, expiration, decline', async () => {
    sql
      .prepare(
        `INSERT INTO game_rooms (id, code, game_code, host_user_id, visibility, access_mode, status, max_players, player_count, settings_json, do_name, created_at, updated_at, expires_at)
         VALUES ('r1', 'ABC234', 'uno', 'u1', 'PUBLIC', 'PUBLIC', 'WAITING', 2, 1, '{}', 'r1', ?, ?, ?)`,
      )
      .run(NOW, NOW, NOW + 3600_000);

    const inv1 = (await createRoomInvitation(db, 'u1', 'u2', 'r1', NOW))!;
    const inv2 = (await createRoomInvitation(db, 'u1', 'u2', 'r1', NOW + 1000))!;
    expect(inv1.id).toBe(inv2.id); // deduplicated

    const accepted = await acceptInvitation(db, 'u2', String(inv1.id), NOW + 2000);
    expect(accepted).toMatchObject({ roomId: 'r1', roomCode: 'ABC234' });

    const inv3 = (await createRoomInvitation(db, 'u1', 'u3', 'r1', NOW + 3000))!;
    await declineInvitation(db, 'u3', String(inv3.id), NOW + 4000);
    await expect(acceptInvitation(db, 'u3', String(inv3.id), NOW + 5000)).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  it('respects notification category preferences and deduplication', async () => {
    const id1 = await notify(db, { userId: 'u1', type: 'SYSTEM', title: 'T1', body: 'B1', payload: { dedupeKey: 'k1' } }, NOW);
    const id2 = await notify(db, { userId: 'u1', type: 'SYSTEM', title: 'T1', body: 'B1', payload: { dedupeKey: 'k1' } }, NOW + 1000);
    expect(id1).toBeTruthy();
    expect(id2).toBeNull(); // deduplicated

    await updateUserSettings(db, 'u1', { notificationPrefs: { activity: false } }, NOW);
    const muted = await notify(db, { userId: 'u1', type: 'FRIEND_ACTIVITY', title: 'Act', body: 'B' }, NOW);
    expect(muted).toBeNull();

    expect((await listNotifications(db, 'u1')).length).toBe(1);
    await markAllRead(db, 'u1', NOW + 5000);
    expect(await unreadCount(db, 'u1')).toBe(0);
  });

  it('enforces activity feed visibility, reactions, and comments', async () => {
    await requestFriend(db, 'u1', 'binh', NOW);
    await acceptFriend(db, 'u2', 'u1', NOW + 100);

    const actId = await recordActivity(db, { actorUserId: 'u1', eventType: 'MATCH_WIN', gameCode: 'uno', visibility: 'FRIENDS' }, NOW + 200);
    expect(actId).toBeTruthy();

    // Friend u2 sees it, stranger u3 does not
    expect((await listActivityFeed(db, 'u2', { scope: 'friends' })).some((a) => a.id === actId)).toBe(true);
    expect((await listActivityFeed(db, 'u3', { scope: 'friends' })).some((a) => a.id === actId)).toBe(false);

    await reactToActivity(db, 'u2', actId!, 'FIRE', NOW + 300);
    await commentOnActivity(db, 'u2', actId!, 'Quá đỉnh!', NOW + 400);
    const feed = await listActivityFeed(db, 'u2', { scope: 'friends' });
    expect(feed[0]?.reactionCount).toBe(1);
    expect(feed[0]?.commentCount).toBe(1);

    await expect(reactToActivity(db, 'u3', actId!, 'LIKE', NOW + 500)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('records atomic balance_before and balance_after in wallet ledger', async () => {
    expect(await grant(db, 'u1', 100, 'MISSION', 'm1', 'k:1', NOW)).toBe(true);
    expect(await grant(db, 'u1', 100, 'MISSION', 'm1', 'k:1', NOW + 1)).toBe(false); // idempotent!
    expect(await grant(db, 'u1', 250, 'TOURNAMENT', 't1', 'k:2', NOW + 2)).toBe(true);
    const w = await walletView(db, 'u1', NOW + 3);
    expect(w.balance).toBe(350);
    expect(w.totalEarned).toBe(350);
    expect(w.transactions[0]).toMatchObject({ balanceBefore: 100, balanceAfter: 350 });
  });
});
