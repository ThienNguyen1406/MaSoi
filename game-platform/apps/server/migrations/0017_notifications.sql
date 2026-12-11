CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK (type IN (
    'FRIEND_REQUEST',
    'FRIEND_ACCEPTED',
    'GAME_INVITE',
    'ROOM_INVITE',
    'CHALLENGE',
    'TOURNAMENT',
    'ACHIEVEMENT',
    'MISSION_COMPLETED',
    'REWARD_RECEIVED',
    'FRIEND_ACTIVITY',
    'SYSTEM'
  )),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  deep_link TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  read_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(user_id, read_at);
