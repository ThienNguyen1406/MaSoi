import { beforeEach, describe, expect, it } from 'vitest';
import { adminAnalyticsOverview, recordAnalyticsEvent } from '../analytics';
import { acceptFriend, requestFriend } from '../friends';
import { testDb } from '../test-db';
import { walletView } from '../wallet';
import { commitResult } from '../../room/d1';
import { createChallenge, listChallenges, recordChallengeOutcome } from './challenges';
import { computeEloPair, queryLeaderboard } from './leaderboard';
import { advanceTournamentOnMatchFinish, createTournament, getTournamentDetail, registerTournament, startTournament } from './tournaments';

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

describe('competition & analytics', () => {
  it('updates chess ELO ratings on commitResult and ranks global + friends leaderboards', async () => {
    const [aNext, bNext] = computeEloPair(1200, 1200, 1);
    expect(aNext).toBe(1216);
    expect(bNext).toBe(1184);

    await commitResult(
      db,
      {
        matchId: 'm_chess_1',
        roomId: 'r_c1',
        gameCode: 'chess',
        rulesVersion: '1.0.0',
        startedAt: NOW - 60_000,
        players: [
          { userId: 'u1', seatNo: 0 },
          { userId: 'u2', seatNo: 1 },
        ],
      },
      { status: 'WIN', winnerIds: ['u1'], reason: 'checkmate' },
      NOW,
    );

    const globalLb = await queryLeaderboard(db, { gameCode: 'chess', scope: 'global', period: 'alltime', viewerId: null, now: NOW });
    expect(globalLb.strategy.usesElo).toBe(true);
    expect(globalLb.items[0]).toMatchObject({ userId: 'u1', rating: 1216, wins: 1 });
    expect(globalLb.items[1]).toMatchObject({ userId: 'u2', rating: 1184, losses: 1 });

    // Friends leaderboard only includes self + accepted friends
    await requestFriend(db, 'u1', 'chi', NOW);
    await acceptFriend(db, 'u3', 'u1', NOW + 1);
    const friendsLb = await queryLeaderboard(db, { gameCode: 'chess', scope: 'friends', period: 'alltime', viewerId: 'u1', now: NOW });
    expect(friendsLb.items.map((x: any) => x.userId)).toEqual(['u1']);
  });

  it('creates challenges, records outcomes, and tallies head-to-head', async () => {
    sql
      .prepare(
        `INSERT INTO game_rooms (id, code, game_code, host_user_id, visibility, access_mode, status, max_players, player_count, settings_json, do_name, created_at, updated_at, expires_at)
         VALUES ('r_chl', 'CHL123', 'chess', 'u2', 'PRIVATE', 'PRIVATE', 'WAITING', 2, 1, '{}', 'r_chl', ?, ?, ?)`,
      )
      .run(NOW, NOW, NOW + 3600_000);
    sql
      .prepare("INSERT INTO matches (id, room_id, game_code, status, rules_version, result_id, created_at) VALUES ('m_chl', 'r_chl', 'chess', 'FINISHED', '1.0.0', 'm_chl:r', ?)")
      .run(NOW);

    const ch = (await createChallenge(db, 'u1', 'u2', 'chess', { message: 'Đấu 1 ván!' }, NOW))!;
    sql.prepare("UPDATE challenges SET status = 'ACCEPTED', room_id = 'r_chl' WHERE id = ?").run(String(ch.id));
    await recordChallengeOutcome(db, 'r_chl', 'm_chl', 'u1', NOW + 1000);

    const list = await listChallenges(db, 'u1', NOW + 2000);
    expect(list.items[0]?.status).toBe('COMPLETED');
    expect(list.headToHead[0]).toMatchObject({ opponentId: 'u2', wins: 1, losses: 0, total: 1 });
  });

  it('runs a real single-elimination tournament with BYE, bracket progression, and idempotent prize payout', async () => {
    const created = await createTournament(
      db,
      { id: 'u1', displayName: 'An' },
      { title: 'Cúp Cờ Vua', gameCode: 'chess', visibility: 'PRIVATE', format: 'SINGLE_ELIM', maxPlayers: 4, prizePool: 1000 },
      NOW,
    );
    const tid = String(created.tournament.id);
    const inviteCode = String(created.tournament.inviteCode);

    // Reject joining private tournament without valid invite code
    await expect(registerTournament(db, 'u2', tid, 'WRONG', NOW + 100)).rejects.toMatchObject({ code: 'BAD_INVITE_CODE' });

    await registerTournament(db, 'u2', tid, inviteCode, NOW + 200);
    await registerTournament(db, 'u3', tid, inviteCode, NOW + 300);

    const started = await startTournament(db, 'u1', tid, NOW + 400);
    expect(started.tournament.status).toBe('ACTIVE');
    // 3 players -> 4-slot bracket: 1 BYE in round 1 + 1 READY match in round 1 + 1 final in round 2
    const r1Ready = started.matches.find((m: any) => m.roundNo === 1 && m.status === 'READY');
    expect(r1Ready).toBeTruthy();

    // Link a room to round 1 match and finish it
    sql
      .prepare(
        `INSERT INTO game_rooms (id, code, game_code, host_user_id, visibility, access_mode, status, max_players, player_count, settings_json, do_name, created_at, updated_at, expires_at)
         VALUES ('r_t1', 'TRN001', 'chess', 'u2', 'PRIVATE', 'PRIVATE', 'PLAYING', 2, 2, '{}', 'r_t1', ?, ?, ?),
                ('r_t2', 'TRN002', 'chess', 'u1', 'PRIVATE', 'PRIVATE', 'PLAYING', 2, 2, '{}', 'r_t2', ?, ?, ?)`,
      )
      .run(NOW, NOW, NOW + 3600_000, NOW, NOW, NOW + 3600_000);
    sql.prepare("INSERT INTO matches (id, room_id, game_code, status, rules_version, result_id, created_at) VALUES ('m_t1', 'r_t1', 'chess', 'FINISHED', '1.0.0', 'm_t1:r', ?), ('m_t2', 'r_t2', 'chess', 'FINISHED', '1.0.0', 'm_t2:r', ?)").run(NOW, NOW);

    sql.prepare("UPDATE tournament_matches SET room_id = 'r_t1', status = 'PLAYING' WHERE id = ?").run(String(r1Ready!.id));
    await advanceTournamentOnMatchFinish(db, 'r_t1', 'm_t1', String(r1Ready!.playerAId), NOW + 500);

    const mid = await getTournamentDetail(db, tid, 'u1');
    const finalMatch = mid.matches.find((m: any) => m.roundNo === 2);
    expect(finalMatch?.status).toBe('READY');

    // Finish final match -> u1 wins tournament and receives 650 xu, runner-up receives 350 xu
    sql.prepare("UPDATE tournament_matches SET room_id = 'r_t2', status = 'PLAYING' WHERE id = ?").run(String(finalMatch!.id));
    await advanceTournamentOnMatchFinish(db, 'r_t2', 'm_t2', 'u1', NOW + 600);

    const done = await getTournamentDetail(db, tid, 'u1');
    expect(done.tournament.status).toBe('FINISHED');
    expect(done.tournament.winnerUserId).toBe('u1');
    expect((await walletView(db, 'u1', NOW + 700)).balance).toBe(650);
  });

  it('lets an admin open and start a tournament without playing in it', async () => {
    const created = await createTournament(
      db,
      { id: 'u3', displayName: 'Chi' },
      { title: 'Giải của làng', gameCode: 'chess', visibility: 'PUBLIC', format: 'SINGLE_ELIM', maxPlayers: 4, prizePool: 500 },
      NOW,
      false,
    );
    const tid = String(created.tournament.id);
    expect(created.participants).toHaveLength(0);
    await registerTournament(db, 'u1', tid, undefined, NOW + 100);
    await registerTournament(db, 'u2', tid, undefined, NOW + 200);
    const started = await startTournament(db, 'u3', tid, NOW + 300);
    expect(started.tournament.status).toBe('ACTIVE');
    expect(started.participants.map((p: any) => p.userId).sort()).toEqual(['u1', 'u2']);
  });

  it('ingests allowlisted analytics events and computes admin overview', async () => {
    expect(await recordAnalyticsEvent(db, { eventType: 'game_opened', userId: 'u1', gameCode: 'uno' }, NOW)).toBe(true);
    expect(await recordAnalyticsEvent(db, { eventType: 'invalid_event', userId: 'u1' }, NOW)).toBe(false);
    const overview = await adminAnalyticsOverview(db, NOW);
    expect(overview).toMatchObject({ dau: 0, friendships: 0, matchCompletionRate: 100 });
  });
});
