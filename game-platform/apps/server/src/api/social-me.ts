import { z } from 'zod';
import { recordAnalyticsEvent } from '../lib/analytics';
import { requireUser } from '../lib/auth';
import { listRecentGames, setGameFavorite } from '../lib/catalog';
import { listTournaments } from '../lib/competition/tournaments';
import * as db from '../lib/db';
import { listFriends, suggestFriends } from '../lib/friends';
import { listNotifications, markAllRead, markRead, unreadCount } from '../lib/notifications';
import { getPresenceMap, heartbeat } from '../lib/presence';
import { getUserLevel, rewardsView } from '../lib/rewards';
import { commentOnActivity, listActivityFeed, reactToActivity } from '../lib/social/activity';
import { blockUser, listBlocked, unblockUser } from '../lib/social/blocks';
import {
  acceptInvitation,
  cancelInvitation,
  createGameInvitation,
  createRoomInvitation,
  declineInvitation,
  listInvitations,
} from '../lib/social/invitations';
import { getUserSettings, updateUserSettings } from '../lib/user-settings';
import { walletView } from '../lib/wallet';
import { route } from './core';

const blockBody = z.object({ userId: z.string().min(1).max(64) });
const inviteBody = z.object({
  receiverId: z.string().min(1).max(64),
  type: z.enum(['ROOM', 'GAME']).default('ROOM'),
  roomId: z.string().max(64).optional(),
  gameCode: z.string().max(32).optional(),
  message: z.string().max(120).optional(),
});
const presenceBody = z
  .object({
    status: z.enum(['ONLINE', 'IN_GAME', 'IN_ROOM', 'AWAY', 'OFFLINE']).optional(),
    gameCode: z.string().max(32).nullable().optional(),
    roomId: z.string().max(64).nullable().optional(),
  })
  .default({});
const settingsPatchBody = z.object({
  showPresence: z.boolean().optional(),
  showCurrentRoom: z.boolean().optional(),
  profileVisibility: z.enum(['PUBLIC', 'FRIENDS', 'PRIVATE']).optional(),
  allowFriendRequests: z.boolean().optional(),
  allowChallenges: z.boolean().optional(),
  notificationPrefs: z
    .object({
      social: z.boolean().optional(),
      invites: z.boolean().optional(),
      competition: z.boolean().optional(),
      rewards: z.boolean().optional(),
      activity: z.boolean().optional(),
    })
    .optional(),
});
const reactBody = z.object({ reaction: z.enum(['LIKE', 'FIRE', 'CLAP', 'PARTY']).default('LIKE') });
const commentBody = z.object({ body: z.string().trim().min(1).max(240) });
const analyticsBody = z.object({
  eventType: z.string().min(1).max(40),
  gameCode: z.string().max(32).nullable().optional(),
  roomId: z.string().max(64).nullable().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

export const socialMeRoutes = [
  route('GET', '/me', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    const isReg = u.accountType === 'REGISTERED';
    const [wallet, level, unread, activeRooms, settings] = await Promise.all([
      isReg ? walletView(c.env.DB, u.id, c.now) : Promise.resolve(null),
      isReg ? getUserLevel(c.env.DB, u.id, c.now) : Promise.resolve({ level: 1, xp: 0, currentLevelXp: 0, nextLevelXp: 100, progressPct: 0 }),
      isReg ? unreadCount(c.env.DB, u.id) : Promise.resolve(0),
      db.listUserActiveRooms(c.env.DB, u.id, c.now).catch(() => ({ results: [] })),
      isReg ? getUserSettings(c.env.DB, u.id) : Promise.resolve(null),
    ]);
    return {
      user: { id: u.id, username: u.username, displayName: u.displayName, accountType: u.accountType, role: u.role, avatarKey: u.avatarKey },
      level,
      wallet: wallet ? { balance: wallet.balance, checkin: wallet.checkin } : null,
      unreadNotifications: unread,
      activeRooms: activeRooms.results,
      settings,
    };
  }),

  route('GET', '/me/settings', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    return { settings: await getUserSettings(c.env.DB, u.id) };
  }),

  route('PATCH', '/me/settings', { auth: 'user', body: settingsPatchBody }, async (c) => {
    const u = requireUser(c.user);
    return { settings: await updateUserSettings(c.env.DB, u.id, c.body, c.now) };
  }),

  route('GET', '/me/friends/suggestions', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    return { items: await suggestFriends(c.env.DB, u.id, 10) };
  }),

  route('GET', '/me/blocks', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    return { items: await listBlocked(c.env.DB, u.id) };
  }),

  route('POST', '/me/blocks', { auth: 'user', body: blockBody }, async (c) => {
    const u = requireUser(c.user);
    await blockUser(c.env.DB, u.id, c.body.userId, c.now);
    return { ok: true };
  }),

  route('DELETE', '/me/blocks/:userId', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    await unblockUser(c.env.DB, u.id, c.params.userId!);
    return { ok: true };
  }),

  route('GET', '/me/notifications', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    const beforeParam = c.url.searchParams.get('before');
    const before = beforeParam && /^\d+$/.test(beforeParam) ? Number(beforeParam) : Number.MAX_SAFE_INTEGER;
    const unreadOnly = c.url.searchParams.get('unread') === '1';
    const items = await listNotifications(c.env.DB, u.id, { limit: 40, before, unreadOnly });
    const unread = await unreadCount(c.env.DB, u.id);
    return { items, unread };
  }),

  route('POST', '/me/notifications/:id/read', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    await markRead(c.env.DB, u.id, c.params.id!, c.now);
    return { ok: true };
  }),

  route('POST', '/me/notifications/read-all', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    await markAllRead(c.env.DB, u.id, c.now);
    return { ok: true };
  }),

  route('POST', '/me/presence', { auth: 'user', body: presenceBody }, async (c) => {
    const u = requireUser(c.user);
    await heartbeat(c.env.DB, u.id, c.body, c.now);
    return { ok: true };
  }),

  route('GET', '/me/presence/friends', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    const f = await listFriends(c.env.DB, u.id);
    const ids = f.friends.map((x) => x.userId);
    const map = await getPresenceMap(c.env.DB, ids, c.now);
    return {
      items: map,
      friends: f.friends.map((x) => ({ ...x, presence: map[x.userId] ?? { status: 'OFFLINE', gameCode: null, roomId: null, roomCode: null, joinable: false, updatedAt: 0 } })),
    };
  }),

  route('POST', '/me/invitations', { auth: 'user', body: inviteBody }, async (c) => {
    const u = requireUser(c.user);
    const invitation =
      c.body.type === 'GAME' && c.body.gameCode
        ? await createGameInvitation(c.env.DB, u.id, c.body.receiverId, c.body.gameCode, c.now, c.body.message)
        : await createRoomInvitation(c.env.DB, u.id, c.body.receiverId, c.body.roomId ?? '', c.now, c.body.message);
    return { invitation };
  }),

  route('GET', '/me/invitations', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    const box = c.url.searchParams.get('box') === 'outgoing' ? 'outgoing' : 'incoming';
    return { items: await listInvitations(c.env.DB, u.id, box, c.now) };
  }),

  route('POST', '/me/invitations/:id/accept', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    return acceptInvitation(c.env.DB, u.id, c.params.id!, c.now);
  }),

  route('POST', '/me/invitations/:id/decline', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    await declineInvitation(c.env.DB, u.id, c.params.id!, c.now);
    return { ok: true };
  }),

  route('DELETE', '/me/invitations/:id', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    await cancelInvitation(c.env.DB, u.id, c.params.id!, c.now);
    return { ok: true };
  }),

  route('POST', '/me/favorites/:code', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    return setGameFavorite(c.env.DB, u.id, c.params.code!, true, c.now);
  }),

  route('DELETE', '/me/favorites/:code', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    return setGameFavorite(c.env.DB, u.id, c.params.code!, false, c.now);
  }),

  route('GET', '/me/recent-games', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    return { items: await listRecentGames(c.env.DB, u.id, 12) };
  }),

  route('GET', '/activity', { auth: 'optional' }, async (c) => {
    const scopeParam = c.url.searchParams.get('scope');
    const scope = scopeParam === 'global' || scopeParam === 'user' || scopeParam === 'friends' ? scopeParam : c.user ? 'friends' : 'global';
    const targetUserId = c.url.searchParams.get('userId') ?? undefined;
    const beforeParam = c.url.searchParams.get('before');
    const before = beforeParam && /^\d+$/.test(beforeParam) ? Number(beforeParam) : Number.MAX_SAFE_INTEGER;
    const items = await listActivityFeed(c.env.DB, c.user?.id ?? null, { scope, targetUserId, before, limit: 20 });
    return { items };
  }),

  route('POST', '/activity/:id/react', { auth: 'user', body: reactBody }, async (c) => {
    const u = requireUser(c.user);
    return reactToActivity(c.env.DB, u.id, c.params.id!, c.body.reaction, c.now);
  }),

  route('POST', '/activity/:id/comments', { auth: 'user', body: commentBody }, async (c) => {
    const u = requireUser(c.user);
    const comment = await commentOnActivity(c.env.DB, u.id, c.params.id!, c.body.body, c.now);
    return { comment };
  }),

  route('GET', '/me/realtime', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    const [unread, incomingInvites, friendsData] = await Promise.all([
      unreadCount(c.env.DB, u.id),
      listInvitations(c.env.DB, u.id, 'incoming', c.now),
      listFriends(c.env.DB, u.id),
    ]);
    const presence = await getPresenceMap(
      c.env.DB,
      friendsData.friends.map((x) => x.userId),
      c.now,
    );
    return {
      serverTime: c.now,
      unreadNotifications: unread,
      incomingInvitations: incomingInvites.filter((i: any) => i.status === 'PENDING').slice(0, 5),
      friendsOnline: friendsData.friends
        .map((f) => ({ ...f, presence: presence[f.userId] }))
        .filter((f) => f.presence && f.presence.status !== 'OFFLINE'),
    };
  }),

  route('GET', '/feed/home', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    const isReg = u.accountType === 'REGISTERED';
    const [wallet, rewards, rooms, notifications, unread, activeRooms, activity, tournaments, friendsData] = await Promise.all([
      isReg ? walletView(c.env.DB, u.id, c.now) : Promise.resolve(null),
      isReg ? rewardsView(c.env.DB, u.id, c.now) : Promise.resolve(null),
      db.listBrowseRooms(c.env.DB, u.id, null, 'ALL', { t: Number.MAX_SAFE_INTEGER, id: '' }, c.now, 8),
      isReg ? listNotifications(c.env.DB, u.id, 8) : Promise.resolve([]),
      isReg ? unreadCount(c.env.DB, u.id) : Promise.resolve(0),
      db.listUserActiveRooms(c.env.DB, u.id, c.now).catch(() => ({ results: [] })),
      listActivityFeed(c.env.DB, u.id, { scope: 'friends', limit: 8 }).catch(() => []),
      listTournaments(c.env.DB, u.id).catch(() => []),
      isReg ? listFriends(c.env.DB, u.id) : Promise.resolve({ friends: [], incoming: [], outgoing: [] }),
    ]);
    const presenceMap = isReg
      ? await getPresenceMap(
          c.env.DB,
          friendsData.friends.map((f) => f.userId),
          c.now,
        )
      : {};
    const onlineFriends = friendsData.friends
      .map((f) => ({ ...f, presence: presenceMap[f.userId] }))
      .filter((f) => f.presence && f.presence.status !== 'OFFLINE');

    return {
      wallet,
      rewards,
      rooms: rooms.results.map((r) => ({ ...r, hasPassword: Boolean(r.hasPassword) })),
      activeRooms: activeRooms.results,
      notifications,
      unreadNotifications: unread,
      activity,
      tournaments: tournaments.slice(0, 4),
      onlineFriends,
    };
  }),

  route('POST', '/analytics/events', { auth: 'optional', body: analyticsBody, ipLimit: 60 }, async (c) => {
    const ok = await recordAnalyticsEvent(
      c.env.DB,
      { eventType: c.body.eventType, userId: c.user?.id ?? null, gameCode: c.body.gameCode ?? null, roomId: c.body.roomId ?? null, meta: c.body.meta },
      c.now,
    );
    return { ok };
  }),
];
