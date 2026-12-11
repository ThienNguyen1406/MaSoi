import { fail } from './http';

export interface CatalogGame {
  code: string;
  name: string;
  description: string | null;
  minPlayers: number;
  maxPlayers: number;
  rulesVersion: string;
  category: string;
  difficulty: string;
  estMinutes: number;
  featured: boolean;
  supportsSolo: boolean;
  activeRooms: number;
  activePlayers: number;
  popularity: number;
  isFavorite: boolean;
  friendsPlayed: number;
  lastPlayedAt: number | null;
}

export async function listCatalogGames(db: D1Database, viewerId: string | null, now: number): Promise<CatalogGame[]> {
  const [gamesRes, roomCounts, matchCounts, favRes, recentRes, friendsPlayedRes] = await Promise.all([
    db
      .prepare(
        `SELECT code, name, description, min_players AS minPlayers, max_players AS maxPlayers,
                rules_version AS rulesVersion,
                COALESCE(category, 'casual') AS category,
                COALESCE(difficulty, 'easy') AS difficulty,
                COALESCE(est_minutes, 10) AS estMinutes,
                COALESCE(featured, 0) AS featured
         FROM games WHERE enabled = 1 ORDER BY sort_order, code`,
      )
      .all<{
        code: string;
        name: string;
        description: string | null;
        minPlayers: number;
        maxPlayers: number;
        rulesVersion: string;
        category: string;
        difficulty: string;
        estMinutes: number;
        featured: number;
      }>(),
    db
      .prepare(
        `SELECT game_code AS gameCode, COUNT(*) AS rooms, COALESCE(SUM(player_count), 0) AS players
         FROM game_rooms
         WHERE status = 'PLAYING' OR (status = 'WAITING' AND expires_at > ?1)
         GROUP BY game_code`,
      )
      .bind(now)
      .all<{ gameCode: string; rooms: number; players: number }>(),
    db
      .prepare("SELECT game_code AS gameCode, COUNT(*) AS n FROM matches WHERE status = 'FINISHED' GROUP BY game_code")
      .all<{ gameCode: string; n: number }>(),
    viewerId
      ? db
          .prepare('SELECT game_code AS gameCode FROM game_favorites WHERE user_id = ?1')
          .bind(viewerId)
          .all<{ gameCode: string }>()
          .catch(() => ({ results: [] as { gameCode: string }[] }))
      : Promise.resolve({ results: [] as { gameCode: string }[] }),
    viewerId
      ? db
          .prepare('SELECT game_code AS gameCode, last_played_at AS lastPlayedAt FROM recent_games WHERE user_id = ?1')
          .bind(viewerId)
          .all<{ gameCode: string; lastPlayedAt: number }>()
          .catch(() => ({ results: [] as { gameCode: string; lastPlayedAt: number }[] }))
      : Promise.resolve({ results: [] as { gameCode: string; lastPlayedAt: number }[] }),
    viewerId
      ? db
          .prepare(
            `SELECT s.game_code AS gameCode, COUNT(DISTINCT s.user_id) AS n
             FROM user_statistics s
             JOIN friendships f ON f.status = 'ACCEPTED'
               AND ((f.user_a = ?1 AND f.user_b = s.user_id) OR (f.user_b = ?1 AND f.user_a = s.user_id))
             WHERE s.games_played > 0
             GROUP BY s.game_code`,
          )
          .bind(viewerId)
          .all<{ gameCode: string; n: number }>()
          .catch(() => ({ results: [] as { gameCode: string; n: number }[] }))
      : Promise.resolve({ results: [] as { gameCode: string; n: number }[] }),
  ]);

  const activeMap = new Map(roomCounts.results.map((r) => [r.gameCode, r]));
  const popMap = new Map(matchCounts.results.map((r) => [r.gameCode, r.n]));
  const favSet = new Set(favRes.results.map((r) => r.gameCode));
  const recentMap = new Map(recentRes.results.map((r) => [r.gameCode, r.lastPlayedAt]));
  const friendMap = new Map(friendsPlayedRes.results.map((r) => [r.gameCode, r.n]));

  return gamesRes.results.map((g) => {
    const act = activeMap.get(g.code);
    return {
      code: g.code,
      name: g.name,
      description: g.description,
      minPlayers: g.minPlayers,
      maxPlayers: g.maxPlayers,
      rulesVersion: g.rulesVersion,
      category: g.category,
      difficulty: g.difficulty,
      estMinutes: g.estMinutes,
      featured: Boolean(g.featured),
      supportsSolo: g.minPlayers <= 1,
      activeRooms: act?.rooms ?? 0,
      activePlayers: act?.players ?? 0,
      popularity: popMap.get(g.code) ?? 0,
      isFavorite: favSet.has(g.code),
      friendsPlayed: friendMap.get(g.code) ?? 0,
      lastPlayedAt: recentMap.get(g.code) ?? null,
    };
  });
}

export async function setGameFavorite(db: D1Database, userId: string, gameCode: string, favorite: boolean, now: number) {
  const exists = await db.prepare('SELECT code FROM games WHERE code = ?1 AND enabled = 1').bind(gameCode).first();
  if (!exists) fail(404, 'GAME_NOT_FOUND', 'Không tìm thấy trò chơi');
  if (favorite) {
    await db
      .prepare('INSERT OR IGNORE INTO game_favorites (user_id, game_code, created_at) VALUES (?1, ?2, ?3)')
      .bind(userId, gameCode, now)
      .run();
  } else {
    await db.prepare('DELETE FROM game_favorites WHERE user_id = ?1 AND game_code = ?2').bind(userId, gameCode).run();
  }
  return { gameCode, isFavorite: favorite };
}

export async function listRecentGames(db: D1Database, userId: string, limit = 10) {
  const r = await db
    .prepare(
      `SELECT rg.game_code AS gameCode, rg.play_count AS playCount, rg.last_played_at AS lastPlayedAt,
              g.name, g.description, g.min_players AS minPlayers, g.max_players AS maxPlayers
       FROM recent_games rg
       JOIN games g ON g.code = rg.game_code
       WHERE rg.user_id = ?1 AND g.enabled = 1
       ORDER BY rg.last_played_at DESC LIMIT ?2`,
    )
    .bind(userId, limit)
    .all();
  return r.results;
}
