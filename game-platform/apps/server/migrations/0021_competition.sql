-- Competition system: 1v1/party challenges and scheduled/bracket/round-robin tournaments.

CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  challenger_id TEXT NOT NULL REFERENCES users(id),
  opponent_id TEXT NOT NULL REFERENCES users(id),
  game_code TEXT NOT NULL REFERENCES games(code),
  mode TEXT NOT NULL DEFAULT 'standard',
  message TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'COMPLETED', 'EXPIRED', 'CANCELLED')),
  room_id TEXT REFERENCES game_rooms(id),
  match_id TEXT REFERENCES matches(id),
  winner_user_id TEXT REFERENCES users(id),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (challenger_id <> opponent_id)
);
CREATE INDEX IF NOT EXISTS idx_challenges_opponent ON challenges(opponent_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_challenges_challenger ON challenges(challenger_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_challenges_room ON challenges(room_id);

CREATE TABLE IF NOT EXISTS tournaments (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  game_code TEXT NOT NULL REFERENCES games(code),
  visibility TEXT NOT NULL DEFAULT 'PUBLIC' CHECK (visibility IN ('PUBLIC', 'PRIVATE', 'FRIENDS_ONLY')),
  format TEXT NOT NULL DEFAULT 'SINGLE_ELIM' CHECK (format IN ('SINGLE_ELIM', 'ROUND_ROBIN')),
  status TEXT NOT NULL DEFAULT 'REGISTRATION' CHECK (status IN ('REGISTRATION', 'ACTIVE', 'FINISHED', 'CANCELLED')),
  invite_code TEXT UNIQUE,
  host_user_id TEXT NOT NULL REFERENCES users(id),
  max_players INTEGER NOT NULL DEFAULT 8 CHECK (max_players BETWEEN 2 AND 32),
  prize_pool INTEGER NOT NULL DEFAULT 500 CHECK (prize_pool >= 0),
  starts_at INTEGER NOT NULL,
  ends_at INTEGER,
  winner_user_id TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tournaments_list ON tournaments(status, visibility, starts_at DESC);

CREATE TABLE IF NOT EXISTS tournament_participants (
  tournament_id TEXT NOT NULL REFERENCES tournaments(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  seed INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  eliminated INTEGER NOT NULL DEFAULT 0,
  reward_claimed INTEGER NOT NULL DEFAULT 0,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (tournament_id, user_id)
);

CREATE TABLE IF NOT EXISTS tournament_matches (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL REFERENCES tournaments(id),
  round_no INTEGER NOT NULL,
  slot_no INTEGER NOT NULL,
  player_a_id TEXT REFERENCES users(id),
  player_b_id TEXT REFERENCES users(id),
  room_id TEXT REFERENCES game_rooms(id),
  match_id TEXT REFERENCES matches(id),
  winner_user_id TEXT REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'READY', 'PLAYING', 'FINISHED', 'BYE')),
  created_at INTEGER NOT NULL,
  finished_at INTEGER,
  UNIQUE (tournament_id, round_no, slot_no)
);
CREATE INDEX IF NOT EXISTS idx_tournament_matches_room ON tournament_matches(room_id);
