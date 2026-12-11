import { getEngine } from '@gp/shared';
import type { Env } from '../../env';
import * as db from '../db';
import { areFriends } from '../friends';
import { fail, newId } from '../http';
import { safeNotify } from '../notifications';
import { recordActivity } from '../social/activity';
import { assertNotBlocked } from '../social/blocks';
import { grant } from '../wallet';

export type TournamentVisibility = 'PUBLIC' | 'PRIVATE' | 'FRIENDS_ONLY';
export type TournamentFormat = 'SINGLE_ELIM' | 'ROUND_ROBIN';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeCode = () => 'T' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => CODE_CHARS[b % 32]).join('');

export async function createTournament(
  database: D1Database,
  host: { id: string; displayName: string },
  input: {
    title: string;
    description?: string;
    gameCode: string;
    visibility: TournamentVisibility;
    format: TournamentFormat;
    maxPlayers: number;
    prizePool: number;
    startsAt?: number;
  },
  now: number,
  /** False for an admin, who runs the tournament without playing in it. */
  hostPlays = true,
) {
  const game = await db.getGame(database, input.gameCode);
  if (!game?.enabled || !getEngine(input.gameCode)) fail(404, 'GAME_NOT_FOUND', 'Trò chơi không tồn tại hoặc đang tắt');

  const id = newId('trn_');
  const inviteCode = makeCode();
  const startsAt = input.startsAt && input.startsAt > now ? input.startsAt : now + 10 * 60_000;
  const maxPlayers = Math.min(Math.max(input.maxPlayers, 2), 16);
  const prizePool = Math.min(Math.max(Math.floor(input.prizePool), 0), 5000);

  await database.batch([
    database
      .prepare(
        `INSERT INTO tournaments (
           id, title, description, game_code, visibility, format, status, invite_code,
           host_user_id, max_players, prize_pool, starts_at, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'REGISTRATION', ?7, ?8, ?9, ?10, ?11, ?12, ?12)`,
      )
      .bind(
        id,
        input.title.trim().slice(0, 80),
        input.description?.trim().slice(0, 300) ?? null,
        input.gameCode,
        input.visibility,
        input.format,
        inviteCode,
        host.id,
        maxPlayers,
        prizePool,
        startsAt,
        now,
      ),
    ...(hostPlays
      ? [database.prepare('INSERT INTO tournament_participants (tournament_id, user_id, seed, joined_at) VALUES (?1, ?2, 1, ?3)').bind(id, host.id, now)]
      : []),
  ]);

  await recordActivity(
    database,
    {
      actorUserId: host.id,
      eventType: 'TOURNAMENT_CREATED',
      gameCode: input.gameCode,
      visibility: input.visibility === 'PUBLIC' ? 'PUBLIC' : 'FRIENDS',
      targetUrl: `/tournaments/?id=${encodeURIComponent(id)}`,
      metadata: { tournamentId: id, title: input.title.trim().slice(0, 80), prizePool },
    },
    now,
  );

  return getTournamentDetail(database, id, host.id);
}

export async function listTournaments(database: D1Database, viewerId: string | null) {
  const r = await database
    .prepare(
      `SELECT t.id, t.title, t.description, t.game_code AS gameCode, t.visibility, t.format, t.status,
              t.host_user_id AS hostUserId, t.max_players AS maxPlayers, t.prize_pool AS prizePool,
              t.starts_at AS startsAt, t.ends_at AS endsAt, t.winner_user_id AS winnerUserId, t.created_at AS createdAt,
              COALESCE(p.display_name, u.username) AS hostName,
              (SELECT COUNT(*) FROM tournament_participants tp WHERE tp.tournament_id = t.id) AS participantCount,
              CASE WHEN ?1 IS NOT NULL AND EXISTS (SELECT 1 FROM tournament_participants tp WHERE tp.tournament_id = t.id AND tp.user_id = ?1) THEN 1 ELSE 0 END AS isJoined
       FROM tournaments t
       JOIN users u ON u.id = t.host_user_id
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE t.status <> 'CANCELLED'
         AND (
           t.visibility = 'PUBLIC'
           OR (?1 IS NOT NULL AND (
             t.host_user_id = ?1
             OR EXISTS (SELECT 1 FROM tournament_participants tp WHERE tp.tournament_id = t.id AND tp.user_id = ?1)
             OR (
               t.visibility = 'FRIENDS_ONLY'
               AND EXISTS (
                 SELECT 1 FROM friendships f
                 WHERE f.status = 'ACCEPTED'
                   AND ((f.user_a = ?1 AND f.user_b = t.host_user_id) OR (f.user_b = ?1 AND f.user_a = t.host_user_id))
               )
             )
           ))
         )
       ORDER BY CASE t.status WHEN 'ACTIVE' THEN 0 WHEN 'REGISTRATION' THEN 1 ELSE 2 END, t.starts_at DESC
       LIMIT 40`,
    )
    .bind(viewerId)
    .all<Record<string, unknown>>();
  return r.results.map((x) => ({ ...x, isJoined: Boolean(x.isJoined) }));
}

export async function getTournamentDetail(database: D1Database, tournamentId: string, viewerId: string | null, inviteCode?: string | null) {
  const t = await database
    .prepare(
      `SELECT t.id, t.title, t.description, t.game_code AS gameCode, t.visibility, t.format, t.status,
              t.invite_code AS inviteCode, t.host_user_id AS hostUserId, t.max_players AS maxPlayers,
              t.prize_pool AS prizePool, t.starts_at AS startsAt, t.ends_at AS endsAt,
              t.winner_user_id AS winnerUserId, t.created_at AS createdAt,
              COALESCE(p.display_name, u.username) AS hostName
       FROM tournaments t
       JOIN users u ON u.id = t.host_user_id
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE t.id = ?1`,
    )
    .bind(tournamentId)
    .first<Record<string, unknown>>();
  if (!t) fail(404, 'TOURNAMENT_NOT_FOUND', 'Không tìm thấy giải đấu');

  const isHost = viewerId === t!.hostUserId;
  const isParticipant = viewerId
    ? Boolean(await database.prepare('SELECT 1 FROM tournament_participants WHERE tournament_id = ?1 AND user_id = ?2').bind(tournamentId, viewerId).first())
    : false;
  const validInvite = Boolean(inviteCode && inviteCode.toUpperCase() === String(t!.inviteCode ?? '').toUpperCase());

  if (t!.visibility === 'PRIVATE' && !isHost && !isParticipant && !validInvite) {
    fail(403, 'TOURNAMENT_PRIVATE', 'Giải đấu riêng tư — cần mã mời để xem và tham gia');
  }
  if (t!.visibility === 'FRIENDS_ONLY' && !isHost && !isParticipant && !validInvite) {
    if (!viewerId || !(await areFriends(database, viewerId, String(t!.hostUserId)))) {
      fail(403, 'TOURNAMENT_FRIENDS_ONLY', 'Giải đấu chỉ dành cho bạn bè của chủ giải');
    }
  }

  const [participants, matches] = await Promise.all([
    database
      .prepare(
        `SELECT tp.user_id AS userId, u.username, COALESCE(p.display_name, u.username) AS displayName,
                p.avatar_key AS avatarKey, tp.seed, tp.points, tp.wins, tp.losses, tp.eliminated, tp.joined_at AS joinedAt
         FROM tournament_participants tp
         JOIN users u ON u.id = tp.user_id
         LEFT JOIN user_profiles p ON p.user_id = u.id
         WHERE tp.tournament_id = ?1
         ORDER BY tp.points DESC, tp.wins DESC, tp.seed ASC`,
      )
      .bind(tournamentId)
      .all<Record<string, unknown>>(),
    database
      .prepare(
        `SELECT tm.id, tm.round_no AS roundNo, tm.slot_no AS slotNo,
                tm.player_a_id AS playerAId, tm.player_b_id AS playerBId,
                tm.room_id AS roomId, r.code AS roomCode, tm.match_id AS matchId,
                tm.winner_user_id AS winnerUserId, tm.status, tm.finished_at AS finishedAt,
                COALESCE(pa.display_name, ua.username) AS playerAName,
                COALESCE(pb.display_name, ub.username) AS playerBName
         FROM tournament_matches tm
         LEFT JOIN users ua ON ua.id = tm.player_a_id LEFT JOIN user_profiles pa ON pa.user_id = ua.id
         LEFT JOIN users ub ON ub.id = tm.player_b_id LEFT JOIN user_profiles pb ON pb.user_id = ub.id
         LEFT JOIN game_rooms r ON r.id = tm.room_id
         WHERE tm.tournament_id = ?1
         ORDER BY tm.round_no ASC, tm.slot_no ASC`,
      )
      .bind(tournamentId)
      .all<Record<string, unknown>>(),
  ]);

  const { inviteCode: code, ...publicFields } = t! as Record<string, unknown>;
  return {
    tournament: {
      ...publicFields,
      inviteCode: isHost || isParticipant ? code : undefined,
      isHost,
      isJoined: isParticipant,
    } as Record<string, unknown>,
    participants: participants.results.map((p) => ({ ...p, eliminated: Boolean(p.eliminated) })),
    matches: matches.results,
  };
}

export async function registerTournament(database: D1Database, userId: string, tournamentId: string, inviteCode: string | undefined, now: number) {
  const t = await database
    .prepare('SELECT * FROM tournaments WHERE id = ?1')
    .bind(tournamentId)
    .first<{ id: string; host_user_id: string; visibility: TournamentVisibility; status: string; invite_code: string | null; max_players: number }>();
  if (!t) fail(404, 'TOURNAMENT_NOT_FOUND', 'Không tìm thấy giải đấu');
  if (t!.status !== 'REGISTRATION') fail(409, 'REGISTRATION_CLOSED', 'Giải đấu đã đóng đăng ký');

  await assertNotBlocked(database, userId, t!.host_user_id);

  if (t!.visibility === 'PRIVATE' && userId !== t!.host_user_id) {
    if (!inviteCode || inviteCode.trim().toUpperCase() !== (t!.invite_code ?? '').toUpperCase()) {
      fail(403, 'BAD_INVITE_CODE', 'Mã mời giải đấu không hợp lệ');
    }
  }
  if (t!.visibility === 'FRIENDS_ONLY' && userId !== t!.host_user_id) {
    const validCode = Boolean(inviteCode && inviteCode.trim().toUpperCase() === (t!.invite_code ?? '').toUpperCase());
    if (!validCode && !(await areFriends(database, userId, t!.host_user_id))) {
      fail(403, 'TOURNAMENT_FRIENDS_ONLY', 'Giải đấu chỉ dành cho bạn bè của chủ giải');
    }
  }

  const count = await database
    .prepare('SELECT COUNT(*) AS n FROM tournament_participants WHERE tournament_id = ?1')
    .bind(tournamentId)
    .first<{ n: number }>();
  if ((count?.n ?? 0) >= t!.max_players) fail(409, 'TOURNAMENT_FULL', 'Giải đấu đã đủ người');

  await database
    .prepare('INSERT OR IGNORE INTO tournament_participants (tournament_id, user_id, seed, joined_at) VALUES (?1, ?2, ?3, ?4)')
    .bind(tournamentId, userId, (count?.n ?? 0) + 1, now)
    .run();

  return getTournamentDetail(database, tournamentId, userId, inviteCode);
}

export async function joinTournamentByCode(database: D1Database, userId: string, inviteCode: string, now: number) {
  const row = await database
    .prepare('SELECT id FROM tournaments WHERE UPPER(invite_code) = UPPER(?1) LIMIT 1')
    .bind(inviteCode.trim())
    .first<{ id: string }>();
  if (!row) fail(404, 'TOURNAMENT_NOT_FOUND', 'Không tìm thấy giải đấu với mã này');
  return registerTournament(database, userId, row!.id, inviteCode.trim(), now);
}

/** Generate real single-elimination bracket or round-robin matches and activate the tournament. */
export async function startTournament(database: D1Database, actorId: string, tournamentId: string, now: number) {
  const t = await database
    .prepare('SELECT * FROM tournaments WHERE id = ?1')
    .bind(tournamentId)
    .first<{ id: string; host_user_id: string; title: string; format: TournamentFormat; status: string }>();
  if (!t) fail(404, 'TOURNAMENT_NOT_FOUND', 'Không tìm thấy giải đấu');
  if (t!.host_user_id !== actorId) fail(403, 'NOT_HOST', 'Chỉ chủ giải đấu mới có thể bắt đầu');
  if (t!.status !== 'REGISTRATION') fail(409, 'INVALID_STATE', 'Giải đấu không ở trạng thái đăng ký');

  const pRows = await database
    .prepare('SELECT user_id AS userId FROM tournament_participants WHERE tournament_id = ?1 ORDER BY seed ASC, joined_at ASC')
    .bind(tournamentId)
    .all<{ userId: string }>();
  const players = pRows.results.map((p) => p.userId);
  if (players.length < 2) fail(409, 'NOT_ENOUGH_PLAYERS', 'Cần ít nhất 2 người tham gia để bắt đầu giải đấu');

  const stmts: D1PreparedStatement[] = [
    database.prepare("UPDATE tournaments SET status = 'ACTIVE', starts_at = ?2, updated_at = ?2 WHERE id = ?1").bind(tournamentId, now),
  ];

  if (t!.format === 'ROUND_ROBIN') {
    let slot = 0;
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        slot++;
        stmts.push(
          database
            .prepare(
              `INSERT INTO tournament_matches (id, tournament_id, round_no, slot_no, player_a_id, player_b_id, status, created_at)
               VALUES (?1, ?2, 1, ?3, ?4, ?5, 'READY', ?6)`,
            )
            .bind(newId('tm_'), tournamentId, slot, players[i]!, players[j]!, now),
        );
      }
    }
  } else {
    // Single Elimination: pad to next power of 2 with BYEs
    let bracketSize = 2;
    while (bracketSize < players.length) bracketSize *= 2;
    const totalRounds = Math.log2(bracketSize);

    // Pre-create all rounds
    const round1Matches: { slot: number; a: string | null; b: string | null; byeWinner: string | null }[] = [];
    for (let s = 0; s < bracketSize / 2; s++) {
      const a = players[s] ?? null;
      const b = players[bracketSize - 1 - s] ?? null;
      const byeWinner = a && !b ? a : !a && b ? b : null;
      round1Matches.push({ slot: s + 1, a, b, byeWinner });
      stmts.push(
        database
          .prepare(
            `INSERT INTO tournament_matches (id, tournament_id, round_no, slot_no, player_a_id, player_b_id, winner_user_id, status, created_at, finished_at)
             VALUES (?1, ?2, 1, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
          )
          .bind(
            newId('tm_'),
            tournamentId,
            s + 1,
            a,
            b,
            byeWinner,
            byeWinner ? 'BYE' : a && b ? 'READY' : 'PENDING',
            now,
            byeWinner ? now : null,
          ),
      );
    }

    for (let round = 2; round <= totalRounds; round++) {
      const slotsInRound = bracketSize / Math.pow(2, round);
      for (let s = 1; s <= slotsInRound; s++) {
        let a: string | null = null;
        let b: string | null = null;
        if (round === 2) {
          a = round1Matches[(s - 1) * 2]?.byeWinner ?? null;
          b = round1Matches[(s - 1) * 2 + 1]?.byeWinner ?? null;
        }
        stmts.push(
          database
            .prepare(
              `INSERT INTO tournament_matches (id, tournament_id, round_no, slot_no, player_a_id, player_b_id, status, created_at)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
            )
            .bind(newId('tm_'), tournamentId, round, s, a, b, a && b ? 'READY' : 'PENDING', now),
        );
      }
    }
  }

  await database.batch(stmts);

  for (const uid of players) {
    await safeNotify(
      database,
      {
        userId: uid,
        type: 'TOURNAMENT',
        title: `Giải đấu bắt đầu: ${t!.title}`,
        body: 'Lịch thi đấu đã sẵn sàng — bấm để vào trận đấu của bạn!',
        deepLink: `/tournaments/?id=${encodeURIComponent(tournamentId)}`,
        payload: { dedupeKey: `trn_start:${tournamentId}:${uid}`, tournamentId },
      },
      now,
    );
  }

  return getTournamentDetail(database, tournamentId, actorId);
}

/** Open or retrieve the authoritative GameRoom for a specific tournament match. */
export async function openTournamentMatchRoom(
  env: Env,
  user: { id: string; displayName: string },
  tournamentId: string,
  tmId: string,
  createRoomFn: (
    env: Env,
    host: { id: string; displayName: string },
    gameCode: string,
    maxPlayers: number,
    now: number,
    requestId: string,
  ) => Promise<{ roomId: string; roomCode: string }>,
  now: number,
  requestId: string,
) {
  const tm = await env.DB
    .prepare(
      `SELECT tm.*, t.game_code AS gameCode, t.status AS trnStatus
       FROM tournament_matches tm JOIN tournaments t ON t.id = tm.tournament_id
       WHERE tm.id = ?1 AND tm.tournament_id = ?2`,
    )
    .bind(tmId, tournamentId)
    .first<{
      id: string;
      player_a_id: string | null;
      player_b_id: string | null;
      room_id: string | null;
      status: string;
      gameCode: string;
      trnStatus: string;
    }>();
  if (!tm) fail(404, 'MATCH_NOT_FOUND', 'Không tìm thấy cặp đấu');
  if (tm!.trnStatus !== 'ACTIVE') fail(409, 'TOURNAMENT_NOT_ACTIVE', 'Giải đấu không đang diễn ra');
  if (tm!.player_a_id !== user.id && tm!.player_b_id !== user.id) fail(403, 'NOT_PARTICIPANT', 'Bạn không thuộc cặp đấu này');
  if (!tm!.player_a_id || !tm!.player_b_id) fail(409, 'WAITING_OPPONENT', 'Đang chờ đối thủ từ vòng trước');
  if (tm!.status === 'FINISHED' || tm!.status === 'BYE') fail(409, 'MATCH_FINISHED', 'Cặp đấu đã kết thúc');

  if (tm!.room_id) {
    const existing = await db.getRoom(env.DB, tm!.room_id);
    if (existing && (existing.status === 'WAITING' || existing.status === 'PLAYING')) {
      return { roomId: existing.id, roomCode: existing.code };
    }
  }

  const room = await createRoomFn(env, user, tm!.gameCode, 2, now, requestId);
  await env.DB
    .prepare("UPDATE tournament_matches SET room_id = ?2, status = 'PLAYING' WHERE id = ?1")
    .bind(tmId, room.roomId)
    .run();
  return room;
}

/** Called from commitResult when a match inside a tournament room finishes. Advances bracket & pays prizes. */
export async function advanceTournamentOnMatchFinish(
  database: D1Database,
  roomId: string,
  matchId: string,
  winnerUserId: string | null,
  now: number,
): Promise<void> {
  try {
    const tm = await database
      .prepare(
        `SELECT tm.*, t.format, t.title, t.game_code AS gameCode, t.prize_pool AS prizePool
         FROM tournament_matches tm JOIN tournaments t ON t.id = tm.tournament_id
         WHERE tm.room_id = ?1 AND tm.status IN ('READY', 'PLAYING')
         LIMIT 1`,
      )
      .bind(roomId)
      .first<{
        id: string;
        tournament_id: string;
        round_no: number;
        slot_no: number;
        player_a_id: string | null;
        player_b_id: string | null;
        format: TournamentFormat;
        title: string;
        gameCode: string;
        prizePool: number;
      }>();
    if (!tm) return;

    const winner =
      winnerUserId && (winnerUserId === tm.player_a_id || winnerUserId === tm.player_b_id)
        ? winnerUserId
        : tm.player_a_id;
    const loser = winner === tm.player_a_id ? tm.player_b_id : tm.player_a_id;

    const stmts: D1PreparedStatement[] = [
      database
        .prepare("UPDATE tournament_matches SET match_id = ?2, winner_user_id = ?3, status = 'FINISHED', finished_at = ?4 WHERE id = ?1")
        .bind(tm.id, matchId, winner, now),
    ];
    if (winner) {
      stmts.push(
        database
          .prepare('UPDATE tournament_participants SET wins = wins + 1, points = points + 3 WHERE tournament_id = ?1 AND user_id = ?2')
          .bind(tm.tournament_id, winner),
      );
    }
    if (loser) {
      stmts.push(
        database
          .prepare(
            `UPDATE tournament_participants SET losses = losses + 1, eliminated = CASE WHEN ?3 = 'SINGLE_ELIM' THEN 1 ELSE eliminated END
             WHERE tournament_id = ?1 AND user_id = ?2`,
          )
          .bind(tm.tournament_id, loser, tm.format),
      );
    }

    if (tm.format === 'SINGLE_ELIM' && winner) {
      const nextRound = tm.round_no + 1;
      const nextSlot = Math.ceil(tm.slot_no / 2);
      const isA = tm.slot_no % 2 === 1;
      const nextMatch = await database
        .prepare('SELECT id, player_a_id AS a, player_b_id AS b FROM tournament_matches WHERE tournament_id = ?1 AND round_no = ?2 AND slot_no = ?3')
        .bind(tm.tournament_id, nextRound, nextSlot)
        .first<{ id: string; a: string | null; b: string | null }>();
      if (nextMatch) {
        const nextA = isA ? winner : nextMatch.a;
        const nextB = isA ? nextMatch.b : winner;
        stmts.push(
          database
            .prepare("UPDATE tournament_matches SET player_a_id = ?2, player_b_id = ?3, status = ?4 WHERE id = ?1")
            .bind(nextMatch.id, nextA, nextB, nextA && nextB ? 'READY' : 'PENDING'),
        );
      }
    }

    await database.batch(stmts);

    // Check if all matches in this tournament are finished
    const remaining = await database
      .prepare("SELECT COUNT(*) AS n FROM tournament_matches WHERE tournament_id = ?1 AND status NOT IN ('FINISHED', 'BYE')")
      .bind(tm.tournament_id)
      .first<{ n: number }>();

    if ((remaining?.n ?? 0) === 0) {
      let championId = winner;
      if (tm.format === 'ROUND_ROBIN') {
        const top = await database
          .prepare('SELECT user_id AS userId FROM tournament_participants WHERE tournament_id = ?1 ORDER BY points DESC, wins DESC, seed ASC LIMIT 1')
          .bind(tm.tournament_id)
          .first<{ userId: string }>();
        championId = top?.userId ?? winner;
      }
      await database
        .prepare("UPDATE tournaments SET status = 'FINISHED', winner_user_id = ?2, ends_at = ?3, updated_at = ?3 WHERE id = ?1")
        .bind(tm.tournament_id, championId, now)
        .run();

      // Distribute idempotent coin rewards (65% 1st, 35% 2nd)
      if (tm.prizePool > 0 && championId) {
        const standings = await database
          .prepare('SELECT user_id AS userId FROM tournament_participants WHERE tournament_id = ?1 ORDER BY CASE WHEN user_id = ?2 THEN 0 ELSE 1 END, points DESC, wins DESC LIMIT 2')
          .bind(tm.tournament_id, championId)
          .all<{ userId: string }>();
        const firstPrize = standings.results.length > 1 ? Math.round(tm.prizePool * 0.65) : tm.prizePool;
        const secondPrize = standings.results.length > 1 ? tm.prizePool - firstPrize : 0;

        await grant(database, championId, firstPrize, 'TOURNAMENT', tm.tournament_id, `trn_prize:${tm.tournament_id}:1:${championId}`, now);
        await safeNotify(
          database,
          {
            userId: championId,
            type: 'TOURNAMENT',
            title: `Vô địch giải đấu ${tm.title}!`,
            body: `Chúc mừng bạn đã vô địch và nhận +${firstPrize} xu thưởng!`,
            deepLink: `/tournaments/?id=${encodeURIComponent(tm.tournament_id)}`,
            payload: { dedupeKey: `trn_win:${tm.tournament_id}:${championId}`, tournamentId: tm.tournament_id, reward: firstPrize },
          },
          now,
        );
        await recordActivity(
          database,
          {
            actorUserId: championId,
            eventType: 'TOURNAMENT_WON',
            gameCode: tm.gameCode,
            visibility: 'PUBLIC',
            targetUrl: `/tournaments/?id=${encodeURIComponent(tm.tournament_id)}`,
            metadata: { tournamentId: tm.tournament_id, title: tm.title, reward: firstPrize },
          },
          now,
        );

        const runnerUp = standings.results[1]?.userId;
        if (runnerUp && secondPrize > 0) {
          await grant(database, runnerUp, secondPrize, 'TOURNAMENT', tm.tournament_id, `trn_prize:${tm.tournament_id}:2:${runnerUp}`, now);
          await safeNotify(
            database,
            {
              userId: runnerUp,
              type: 'TOURNAMENT',
              title: `Á quân giải đấu ${tm.title}`,
              body: `Bạn đã giành hạng nhì và nhận +${secondPrize} xu thưởng!`,
              deepLink: `/tournaments/?id=${encodeURIComponent(tm.tournament_id)}`,
              payload: { dedupeKey: `trn_2nd:${tm.tournament_id}:${runnerUp}`, tournamentId: tm.tournament_id, reward: secondPrize },
            },
            now,
          );
        }
      }
    }
  } catch {
    /* best effort */
  }
}
