CREATE TABLE IF NOT EXISTS user_presence (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('ONLINE', 'IN_GAME', 'IN_ROOM', 'AWAY', 'OFFLINE')),
  game_code TEXT,
  room_id TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_presence_updated ON user_presence(updated_at DESC);
