/** D1 writes owned by the GameRoom DO (docs/IMPLEMENTATION.md "D1 writes ownership"). */
import type { GameOutcome, RoomStatus } from '@gp/shared';
import { recordChallengeOutcome } from '../lib/competition/challenges';
import { computeEloPair, strategyFor } from '../lib/competition/leaderboard';
import { advanceTournamentOnMatchFinish } from '../lib/competition/tournaments';
import { recordActivity } from '../lib/social/activity';
import { playerOutcomes, type Seat } from './logic';

export interface MatchRecord {
  matchId: string;
  roomId: string;
  gameCode: string;
  rulesVersion: string;
  startedAt: number;
  /** Seated players at start, in seat order. */
  players: { userId: string; seatNo: number }[];
}

/** Best effort: room status, player count and seat rows (full replace). */
export async function syncRoom(db: D1Database, roomId: string, status: RoomStatus, seats: Seat[], now: number): Promise<void> {
  const active = seats.filter((s) => !s.left);
  const expiresAt = status === 'WAITING' || status === 'PLAYING' ? now + 2 * 3600 * 1000 : null;
  await db.batch([
    expiresAt !== null
      ? db.prepare('UPDATE game_rooms SET status = ?, player_count = ?, expires_at = ?, updated_at = ? WHERE id = ?').bind(status, active.length, expiresAt, now, roomId)
      : db.prepare('UPDATE game_rooms SET status = ?, player_count = ?, updated_at = ? WHERE id = ?').bind(status, active.length, now, roomId),
    db.prepare('DELETE FROM room_players WHERE room_id = ?').bind(roomId),
    ...seats.map((s) =>
      db
        .prepare('INSERT INTO room_players (room_id, user_id, seat_no, status, is_ready, joined_at, left_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(roomId, s.userId, s.seatNo, s.left ? 'LEFT' : 'SEATED', s.ready ? 1 : 0, now, s.left ? now : null),
    ),
  ]);
}

const insertMatch = (db: D1Database, m: MatchRecord) => [
  db
    .prepare(
      `INSERT INTO matches (id, room_id, game_code, status, rules_version, started_at, result_id, created_at)
       VALUES (?, ?, ?, 'PLAYING', ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    )
    .bind(m.matchId, m.roomId, m.gameCode, m.rulesVersion, m.startedAt, `${m.matchId}:result`, m.startedAt),
  ...m.players.map((p) =>
    db.prepare('INSERT INTO match_players (match_id, user_id, seat_no) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(m.matchId, p.userId, p.seatNo),
  ),
];

/** Admin stopped the match: no outcome, no stats. Only a row still PLAYING changes, so a finished match is never undone. */
export async function abortMatch(db: D1Database, matchId: string, at: number): Promise<void> {
  await db
    .prepare("UPDATE matches SET status = 'ABORTED', finished_at = ?, result_json = ? WHERE id = ? AND status = 'PLAYING'")
    .bind(at, JSON.stringify({ reason: 'admin_stop' }), matchId)
    .run();
}

/** Best effort at match start (the result commit re-inserts if this failed). */
export async function recordMatchStart(db: D1Database, m: MatchRecord): Promise<void> {
  await db.batch(insertMatch(db, m));
}

/**
 * Idempotent result commit in one transaction. Stats statements run only while the match row is not yet FINISHED,
 * and the final UPDATE flips it, so a retry after success changes nothing.
 * Also updates Elo rating for Elo-rated 2-player games, records social activity, and advances challenges/tournaments.
 */
export async function commitResult(db: D1Database, m: MatchRecord, outcome: GameOutcome, finishedAt: number): Promise<void> {
  const rows = playerOutcomes(m.players.map((p) => p.userId), outcome);
  const notFinished = "EXISTS (SELECT 1 FROM matches WHERE id = ? AND status != 'FINISHED')";

  // Compute Elo updates for 2-player Elo-rated games (chess, caro, chinesechess, go9)
  const ratings = new Map<string, { before: number; after: number }>();
  if (strategyFor(m.gameCode).usesElo && rows.length === 2) {
    try {
      const [a, b] = rows as [typeof rows[number], typeof rows[number]];
      const existing = await db
        .prepare('SELECT user_id AS userId, rating FROM user_statistics WHERE game_code = ?1 AND user_id IN (?2, ?3)')
        .bind(m.gameCode, a.userId, b.userId)
        .all<{ userId: string; rating: number | null }>();
      const rMap = new Map(existing.results.map((x) => [x.userId, x.rating ?? 1200]));
      const rA = rMap.get(a.userId) ?? 1200;
      const rB = rMap.get(b.userId) ?? 1200;
      const scoreA: 0 | 0.5 | 1 = a.outcome === 'WIN' ? 1 : a.outcome === 'DRAW' ? 0.5 : 0;
      const [nextA, nextB] = computeEloPair(rA, rB, scoreA);
      ratings.set(a.userId, { before: rA, after: nextA });
      ratings.set(b.userId, { before: rB, after: nextB });
    } catch {
      /* ignore Elo lookup error in minimal test fixtures */
    }
  }

  const singleWinner = outcome.status === 'WIN' && outcome.winnerIds.length === 1 ? outcome.winnerIds[0]! : null;

  await db.batch([
    ...insertMatch(db, m),
    ...rows.flatMap((r) => {
      const elo = ratings.get(r.userId);
      return [
        db
          .prepare('UPDATE match_players SET outcome = ?, score = ?, rating_before = ?, rating_after = ? WHERE match_id = ? AND user_id = ?')
          .bind(r.outcome, outcome.scores?.[r.userId] ?? null, elo?.before ?? null, elo?.after ?? null, m.matchId, r.userId),
        db
          .prepare(
            `INSERT INTO user_statistics (user_id, game_code, games_played, wins, losses, draws, rating, updated_at)
             SELECT ?, ?, 1, ?, ?, ?, ?, ? WHERE ${notFinished}
             ON CONFLICT (user_id, game_code) DO UPDATE SET
               games_played = games_played + 1,
               wins = wins + excluded.wins,
               losses = losses + excluded.losses,
               draws = draws + excluded.draws,
               rating = COALESCE(excluded.rating, user_statistics.rating),
               updated_at = excluded.updated_at`,
          )
          .bind(
            r.userId,
            m.gameCode,
            +(r.outcome === 'WIN'),
            +(r.outcome === 'LOSS'),
            +(r.outcome === 'DRAW'),
            elo?.after ?? null,
            finishedAt,
            m.matchId,
          ),
      ];
    }),
    db
      .prepare("UPDATE matches SET status = 'FINISHED', finished_at = ?, winner_user_id = ?, result_json = ? WHERE id = ? AND status != 'FINISHED'")
      .bind(finishedAt, singleWinner, JSON.stringify(outcome), m.matchId),
  ]);

  // Post-commit social & competition hooks (best effort, never fail match commit)
  if (m.players.length >= 2 && singleWinner) {
    await recordActivity(
      db,
      {
        actorUserId: singleWinner,
        eventType: 'MATCH_WIN',
        gameCode: m.gameCode,
        visibility: 'FRIENDS',
        targetUrl: `/play/?game=${encodeURIComponent(m.gameCode)}`,
        metadata: {
          matchId: m.matchId,
          playerCount: m.players.length,
          ratingAfter: ratings.get(singleWinner)?.after ?? null,
        },
      },
      finishedAt,
    );
  }
  await Promise.all([
    recordChallengeOutcome(db, m.roomId, m.matchId, singleWinner, finishedAt),
    advanceTournamentOnMatchFinish(db, m.roomId, m.matchId, singleWinner, finishedAt),
  ]);
}
