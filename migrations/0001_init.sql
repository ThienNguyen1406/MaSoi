-- Ma Sói schema. Times are unix ms (INTEGER).

CREATE TABLE players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  emoji TEXT NOT NULL,
  name TEXT NOT NULL,
  suffix INTEGER NOT NULL DEFAULT 1,          -- disambiguates duplicate emoji: label = emoji + (suffix>1 ? '#'+suffix : '') + ' ' + name
  locked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX players_emoji_suffix ON players(emoji, suffix);

CREATE TABLE roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  image_url TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  faction TEXT NOT NULL CHECK (faction IN ('villager','wolf','neutral','solo')),
  deleted INTEGER NOT NULL DEFAULT 0,          -- soft delete: hidden from catalog/new sessions, kept for old sessions
  created_at INTEGER NOT NULL
);

CREATE TABLE role_presets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  roles_json TEXT NOT NULL,                    -- [{"roleId":1,"quantity":2}]
  created_at INTEGER NOT NULL
);

-- One room => at most one session with status != 'ended' (enforced in code).
CREATE TABLE sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','open','playing','ended')),
  paused INTEGER NOT NULL DEFAULT 0,
  winner_faction TEXT,                         -- villager|wolf|solo (neutral allowed too)
  mvp_player_id INTEGER,
  bonus_player_id INTEGER,
  created_at INTEGER NOT NULL,
  opened_at INTEGER,
  started_at INTEGER,
  ended_at INTEGER
);

CREATE TABLE session_roles (
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL REFERENCES roles(id),
  quantity INTEGER NOT NULL CHECK (quantity >= 0),
  used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (session_id, role_id),
  CHECK (used <= quantity)
);

CREATE TABLE session_players (
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','left')),
  life TEXT NOT NULL DEFAULT 'alive' CHECK (life IN ('alive','dead','revived')),
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (session_id, player_id)
);

-- Role snapshot columns keep history correct after a role is edited/deleted.
CREATE TABLE assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL,
  role_name TEXT NOT NULL,
  role_faction TEXT NOT NULL,
  role_image TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL CHECK (source IN ('random','request','gm','transform','replace')),
  active INTEGER NOT NULL DEFAULT 1,
  ended_reason TEXT CHECK (ended_reason IN ('replaced','changed','transformed')),
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX assignments_one_active ON assignments(session_id, player_id) WHERE active = 1;

CREATE TABLE role_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL REFERENCES roles(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','conflict','cancelled')),
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);
CREATE UNIQUE INDEX role_requests_one_pending ON role_requests(session_id, player_id) WHERE status = 'pending';

CREATE TABLE session_winners (
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  PRIMARY KEY (session_id, player_id)
);

-- Audit log of important in-match changes (death, revive, transform, replace, role change, late add).
CREATE TABLE session_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  player_id INTEGER,
  data_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

-- Google Sheets sync jobs. key = 'players' | 'session:<id>'.
CREATE TABLE sync_jobs (
  key TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('pending','syncing','synced','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  updated_at INTEGER NOT NULL
);

-- Seed: "Sói Con" is required by the Hóa Sói action.
-- Other roles come from the Sheet via "Nhập role từ Sheet/Drive".
INSERT INTO roles (name, faction, description, created_at) VALUES
  ('Sói Con', 'wolf', 'Được chuyển hóa từ người bị Sói cắn.', 0);
