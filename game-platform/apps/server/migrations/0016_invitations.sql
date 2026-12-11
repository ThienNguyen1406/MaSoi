CREATE TABLE IF NOT EXISTS invitations (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL REFERENCES users(id),
  receiver_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK (type IN ('ROOM', 'GAME', 'CHALLENGE', 'TOURNAMENT')),
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED')),
  room_id TEXT REFERENCES game_rooms(id),
  game_code TEXT,
  target_id TEXT,
  deep_link TEXT,
  message TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  CHECK (sender_id <> receiver_id)
);
CREATE INDEX IF NOT EXISTS idx_invitations_receiver ON invitations(receiver_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invitations_sender ON invitations(sender_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invitations_room ON invitations(room_id, status);
