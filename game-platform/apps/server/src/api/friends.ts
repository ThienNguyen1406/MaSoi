import { z } from 'zod';
import { requireMember } from '../lib/auth';
import { acceptFriend, listFriends, removeFriend, requestFriend } from '../lib/friends';
import { route } from './core';

const requestBody = z.object({ username: z.string().trim().min(1).max(64) });

export const friendRoutes = [
  route('GET', '/me/friends', { auth: 'user' }, async (c) => listFriends(c.env.DB, requireMember(c.user).id)),

  route('POST', '/me/friends', { auth: 'user', body: requestBody }, async (c) => {
    const u = requireMember(c.user);
    await requestFriend(c.env.DB, u.id, c.body.username, c.now);
    return listFriends(c.env.DB, u.id);
  }),

  route('POST', '/me/friends/:userId/accept', { auth: 'user' }, async (c) => {
    const u = requireMember(c.user);
    await acceptFriend(c.env.DB, u.id, c.params.userId!, c.now);
    return listFriends(c.env.DB, u.id);
  }),

  route('DELETE', '/me/friends/:userId', { auth: 'user' }, async (c) => {
    const u = requireMember(c.user);
    await removeFriend(c.env.DB, u.id, c.params.userId!);
    return listFriends(c.env.DB, u.id);
  }),
];
