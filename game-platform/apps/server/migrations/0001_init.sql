-- Platform schema (docs/DATABASE.md). Times are epoch ms UTC, booleans 0/1, JSON as TEXT.
-- Out of MVP for now: friendships, blocks, chat_messages (chat lives only in the room DO), match_events.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT UNIQUE COLLATE NOCASE,
  password_hash TEXT,
  account_type TEXT NOT NULL CHECK (account_type IN ('REGISTERED', 'GUEST')),
  role TEXT NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'ADMIN')),
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE TABLE user_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  display_name TEXT NOT NULL,
  avatar_key TEXT,
  bio TEXT,
  locale TEXT NOT NULL DEFAULT 'vi',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Opaque session token in an HttpOnly cookie; only its SHA-256 hash is stored. Rotated on /auth/refresh.
CREATE TABLE user_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  refresh_token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  user_agent_hash TEXT
);
CREATE INDEX idx_sessions_user ON user_sessions(user_id);

CREATE TABLE guest_accounts (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  guest_expires_at INTEGER NOT NULL,
  linked_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE games (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  min_players INTEGER NOT NULL,
  max_players INTEGER NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  rules_version TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE game_rooms (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  game_code TEXT NOT NULL REFERENCES games(code),
  host_user_id TEXT NOT NULL REFERENCES users(id),
  visibility TEXT NOT NULL CHECK (visibility IN ('PUBLIC', 'PRIVATE')),
  status TEXT NOT NULL,
  max_players INTEGER NOT NULL,
  player_count INTEGER NOT NULL DEFAULT 0,
  settings_json TEXT NOT NULL,
  do_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  expires_at INTEGER
);
CREATE INDEX idx_rooms_list ON game_rooms(status, visibility, game_code, created_at);

CREATE TABLE room_players (
  room_id TEXT NOT NULL REFERENCES game_rooms(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  seat_no INTEGER,
  status TEXT NOT NULL,
  is_ready INTEGER NOT NULL DEFAULT 0,
  joined_at INTEGER NOT NULL,
  left_at INTEGER,
  PRIMARY KEY (room_id, user_id),
  UNIQUE (room_id, seat_no)
);
CREATE INDEX idx_room_players_user ON room_players(user_id, status);

CREATE TABLE matches (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  game_code TEXT NOT NULL REFERENCES games(code),
  status TEXT NOT NULL,
  rules_version TEXT NOT NULL,
  started_at INTEGER,
  finished_at INTEGER,
  winner_user_id TEXT,
  result_json TEXT,
  result_id TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_matches_game ON matches(game_code, finished_at);
CREATE INDEX idx_matches_room ON matches(room_id, created_at);

CREATE TABLE match_players (
  match_id TEXT NOT NULL REFERENCES matches(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  seat_no INTEGER NOT NULL,
  outcome TEXT,
  score INTEGER,
  rating_before INTEGER,
  rating_after INTEGER,
  PRIMARY KEY (match_id, user_id)
);
CREATE INDEX idx_match_players_user ON match_players(user_id, match_id);

CREATE TABLE user_statistics (
  user_id TEXT NOT NULL REFERENCES users(id),
  game_code TEXT NOT NULL REFERENCES games(code),
  games_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  rating INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, game_code)
);

CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  reporter_user_id TEXT NOT NULL REFERENCES users(id),
  target_user_id TEXT REFERENCES users(id),
  room_id TEXT,
  category TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolver_user_id TEXT
);
CREATE INDEX idx_reports_status ON reports(status, created_at);

CREATE TABLE user_bans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_bans_user ON user_bans(user_id, starts_at, ends_at);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  metadata_json TEXT,
  created_at INTEGER NOT NULL
);

-- Fixed-window rate limit counters (key = '<scope>:<ip or user>:<window start>').
CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

INSERT INTO games (code, name, description, min_players, max_players, enabled, rules_version, sort_order, created_at, updated_at) VALUES
  ('caro', 'Caro', 'Bàn 15x15, 5 quân liên tiếp thắng', 2, 2, 1, '1.0.0', 1, 0, 0),
  ('uno', 'UNO', 'Bài màu số và chức năng, 2–4 người', 2, 4, 1, '1.0.0', 2, 0, 0),
  ('chess', 'Cờ vua', 'Cờ vua có đồng hồ', 2, 2, 1, '1.0.0', 3, 0, 0),
  ('werewolf', 'Ma sói', 'Ẩn vai, đêm/ngày, bỏ phiếu, 6–20 người', 6, 20, 1, '1.0.0', 4, 0, 0);
