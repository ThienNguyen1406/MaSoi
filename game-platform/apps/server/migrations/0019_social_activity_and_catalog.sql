-- Social activity feed, game favorites, server-tracked recent games, and rich catalog metadata.

CREATE TABLE IF NOT EXISTS activity_events (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'MATCH_WIN',
    'ACHIEVEMENT_UNLOCKED',
    'LEVEL_UP',
    'TOURNAMENT_CREATED',
    'TOURNAMENT_WON',
    'MISSION_COMPLETED',
    'PERSONAL_BEST'
  )),
  game_code TEXT,
  visibility TEXT NOT NULL DEFAULT 'FRIENDS' CHECK (visibility IN ('PUBLIC', 'FRIENDS', 'PRIVATE')),
  target_url TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_actor ON activity_events(actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_events(visibility, created_at DESC);

CREATE TABLE IF NOT EXISTS activity_reactions (
  activity_id TEXT NOT NULL REFERENCES activity_events(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  reaction TEXT NOT NULL CHECK (reaction IN ('LIKE', 'FIRE', 'CLAP', 'PARTY')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (activity_id, user_id)
);

CREATE TABLE IF NOT EXISTS activity_comments (
  id TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL REFERENCES activity_events(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_comments_event ON activity_comments(activity_id, created_at ASC);

CREATE TABLE IF NOT EXISTS game_favorites (
  user_id TEXT NOT NULL REFERENCES users(id),
  game_code TEXT NOT NULL REFERENCES games(code),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, game_code)
);
CREATE INDEX IF NOT EXISTS idx_game_favorites_code ON game_favorites(game_code);

CREATE TABLE IF NOT EXISTS recent_games (
  user_id TEXT NOT NULL REFERENCES users(id),
  game_code TEXT NOT NULL REFERENCES games(code),
  play_count INTEGER NOT NULL DEFAULT 1,
  last_played_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, game_code)
);
CREATE INDEX IF NOT EXISTS idx_recent_games_user ON recent_games(user_id, last_played_at DESC);

-- Additive catalog metadata columns on games
ALTER TABLE games ADD COLUMN category TEXT NOT NULL DEFAULT 'casual';
ALTER TABLE games ADD COLUMN difficulty TEXT NOT NULL DEFAULT 'easy';
ALTER TABLE games ADD COLUMN est_minutes INTEGER NOT NULL DEFAULT 10;
ALTER TABLE games ADD COLUMN featured INTEGER NOT NULL DEFAULT 0;

-- Ensure all 5 Master Prompt priority games (flightchess/Ludo, uno, tienlen, chess, blackjack) + voted games are enabled and categorized
UPDATE games SET enabled = 1 WHERE code IN ('chess', 'phom', 'maubinh', 'oanquan', 'baucua');

UPDATE games SET category = 'cards', difficulty = 'medium', est_minutes = 8, featured = 1 WHERE code = 'tienlen';
UPDATE games SET category = 'cards', difficulty = 'easy', est_minutes = 7, featured = 1 WHERE code = 'uno';
UPDATE games SET category = 'casual', difficulty = 'easy', est_minutes = 12, featured = 1 WHERE code = 'flightchess';
UPDATE games SET category = 'strategy', difficulty = 'hard', est_minutes = 15, featured = 1 WHERE code = 'chess';
UPDATE games SET category = 'cards', difficulty = 'easy', est_minutes = 6, featured = 1 WHERE code = 'blackjack';
UPDATE games SET category = 'strategy', difficulty = 'medium', est_minutes = 25, featured = 1 WHERE code = 'monopoly';
UPDATE games SET category = 'party', difficulty = 'easy', est_minutes = 8, featured = 0 WHERE code = 'exploding-kittens';
UPDATE games SET category = 'cards', difficulty = 'hard', est_minutes = 15, featured = 0 WHERE code = 'texas';
UPDATE games SET category = 'casual', difficulty = 'easy', est_minutes = 8, featured = 0 WHERE code = 'domino';
UPDATE games SET category = 'strategy', difficulty = 'hard', est_minutes = 18, featured = 0 WHERE code = 'mahjong-cantonese';
UPDATE games SET category = 'strategy', difficulty = 'medium', est_minutes = 5, featured = 0 WHERE code = 'caro';
UPDATE games SET category = 'cards', difficulty = 'medium', est_minutes = 10, featured = 0 WHERE code = 'phom';
UPDATE games SET category = 'cards', difficulty = 'hard', est_minutes = 10, featured = 0 WHERE code = 'maubinh';
UPDATE games SET category = 'strategy', difficulty = 'medium', est_minutes = 8, featured = 0 WHERE code = 'oanquan';
UPDATE games SET category = 'party', difficulty = 'easy', est_minutes = 6, featured = 0 WHERE code = 'baucua';
