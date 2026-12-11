CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_id TEXT NOT NULL REFERENCES users(id),
  blocked_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked ON user_blocks(blocked_id);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  show_presence INTEGER NOT NULL DEFAULT 1,
  show_current_room INTEGER NOT NULL DEFAULT 1,
  profile_visibility TEXT NOT NULL DEFAULT 'PUBLIC' CHECK (profile_visibility IN ('PUBLIC', 'FRIENDS', 'PRIVATE')),
  allow_friend_requests INTEGER NOT NULL DEFAULT 1,
  allow_challenges INTEGER NOT NULL DEFAULT 1,
  notification_prefs_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);
