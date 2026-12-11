import { requireUser } from '../lib/auth';
import * as db from '../lib/db';
import { getRelationship } from '../lib/friends';
import { fail } from '../lib/http';
import { route } from './core';

export const userRoutes = [
  route('GET', '/users/search', { auth: 'user', ipLimit: 40 }, async (c) => {
    const u = requireUser(c.user);
    const q = (c.url.searchParams.get('q') ?? '').trim();
    if (q.length < 2) fail(400, 'QUERY_TOO_SHORT', 'Nhập ít nhất 2 ký tự');
    if (q.length > 32) fail(400, 'QUERY_TOO_LONG', 'Từ khóa quá dài');
    const rows = (await db.searchUsers(c.env.DB, q, u.id)).results;
    const items = await Promise.all(
      rows.map(async (r) => ({
        ...r,
        relationship: await getRelationship(c.env.DB, u.id, r.userId),
      })),
    );
    return { items };
  }),
];
