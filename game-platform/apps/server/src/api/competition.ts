import { z } from 'zod';
import { assertNotBanned, requirePlayer, requireUser } from '../lib/auth';
import {
  acceptChallenge,
  cancelChallenge,
  createChallenge,
  declineChallenge,
  listChallenges,
} from '../lib/competition/challenges';
import {
  createTournament,
  getTournamentDetail,
  joinTournamentByCode,
  listTournaments,
  openTournamentMatchRoom,
  registerTournament,
  startTournament,
} from '../lib/competition/tournaments';
import { route } from './core';
import { createRoomRecord } from './rooms';

const createChallengeBody = z.object({
  opponentId: z.string().min(1).max(64),
  gameCode: z.string().min(1).max(32),
  mode: z.string().max(32).optional(),
  message: z.string().max(140).optional(),
  expiresInHours: z.number().int().min(1).max(168).optional(),
});

const createTournamentBody = z.object({
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().max(300).optional(),
  gameCode: z.string().min(1).max(32),
  visibility: z.enum(['PUBLIC', 'PRIVATE', 'FRIENDS_ONLY']).default('PUBLIC'),
  format: z.enum(['SINGLE_ELIM', 'ROUND_ROBIN']).default('SINGLE_ELIM'),
  maxPlayers: z.number().int().min(2).max(16).default(8),
  prizePool: z.number().int().min(0).max(5000).default(500),
  startsAt: z.number().int().optional(),
});

const registerTournamentBody = z.object({ inviteCode: z.string().max(32).optional() }).default({});
const joinCodeBody = z.object({ inviteCode: z.string().trim().min(4).max(32) });

export const competitionRoutes = [
  // ---- Challenges ----
  route('GET', '/challenges', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    return listChallenges(c.env.DB, u.id, c.now);
  }),

  route('POST', '/challenges', { auth: 'user', body: createChallengeBody }, async (c) => {
    const u = requirePlayer(c.user);
    await assertNotBanned(c.env.DB, u.id, c.now);
    const challenge = await createChallenge(
      c.env.DB,
      u.id,
      c.body.opponentId,
      c.body.gameCode,
      { mode: c.body.mode, message: c.body.message, expiresInHours: c.body.expiresInHours },
      c.now,
    );
    return { challenge };
  }),

  route('POST', '/challenges/:id/accept', { auth: 'user' }, async (c) => {
    const u = requirePlayer(c.user);
    await assertNotBanned(c.env.DB, u.id, c.now);
    return acceptChallenge(
      c.env,
      u,
      c.params.id!,
      (env, host, gameCode, maxPlayers, now, reqId) =>
        createRoomRecord(env, host, gameCode, 'PRIVATE', maxPlayers, {}, now, reqId, { accessMode: 'PRIVATE', skipHostLimit: true }),
      c.now,
      c.requestId,
    );
  }),

  route('POST', '/challenges/:id/decline', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    await declineChallenge(c.env.DB, u.id, c.params.id!, c.now);
    return { ok: true };
  }),

  route('DELETE', '/challenges/:id', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    await cancelChallenge(c.env.DB, u.id, c.params.id!, c.now);
    return { ok: true };
  }),

  // ---- Tournaments ----
  route('GET', '/tournaments', { auth: 'optional' }, async (c) => {
    return { items: await listTournaments(c.env.DB, c.user?.id ?? null) };
  }),

  // Players host and play; an admin can open a tournament for others without joining it.
  route('POST', '/tournaments', { auth: 'user', body: createTournamentBody }, async (c) => {
    const admin = requireUser(c.user).role === 'ADMIN';
    const u = admin ? requireUser(c.user) : requirePlayer(c.user);
    if (!admin) await assertNotBanned(c.env.DB, u.id, c.now);
    return createTournament(c.env.DB, u, c.body, c.now, !admin);
  }),

  route('POST', '/tournaments/join-code', { auth: 'user', body: joinCodeBody }, async (c) => {
    const u = requirePlayer(c.user);
    await assertNotBanned(c.env.DB, u.id, c.now);
    return joinTournamentByCode(c.env.DB, u.id, c.body.inviteCode, c.now);
  }),

  route('GET', '/tournaments/:id', { auth: 'optional' }, async (c) => {
    const code = c.url.searchParams.get('code');
    return getTournamentDetail(c.env.DB, c.params.id!, c.user?.id ?? null, code);
  }),

  route('POST', '/tournaments/:id/register', { auth: 'user', body: registerTournamentBody }, async (c) => {
    const u = requirePlayer(c.user);
    await assertNotBanned(c.env.DB, u.id, c.now);
    return registerTournament(c.env.DB, u.id, c.params.id!, c.body.inviteCode, c.now);
  }),

  route('POST', '/tournaments/:id/start', { auth: 'user' }, async (c) => {
    const u = requireUser(c.user);
    return startTournament(c.env.DB, u.id, c.params.id!, c.now);
  }),

  route('POST', '/tournaments/:id/matches/:matchId/room', { auth: 'user' }, async (c) => {
    const u = requirePlayer(c.user);
    await assertNotBanned(c.env.DB, u.id, c.now);
    return openTournamentMatchRoom(
      c.env,
      u,
      c.params.id!,
      c.params.matchId!,
      (env, host, gameCode, maxPlayers, now, reqId) =>
        createRoomRecord(env, host, gameCode, 'PRIVATE', maxPlayers, {}, now, reqId, { accessMode: 'PRIVATE', skipHostLimit: true }),
      c.now,
      c.requestId,
    );
  }),
];
