-- Extended room access modes (PUBLIC, PRIVATE, FRIENDS_ONLY, INVITE_ONLY), optional room password, and matchmaking queue.
-- Preserves existing game_rooms.visibility ('PUBLIC' | 'PRIVATE') for 100% backward compatibility.

ALTER TABLE game_rooms ADD COLUMN access_mode TEXT NOT NULL DEFAULT 'PUBLIC' CHECK (access_mode IN ('PUBLIC', 'PRIVATE', 'FRIENDS_ONLY', 'INVITE_ONLY'));
ALTER TABLE game_rooms ADD COLUMN password_hash TEXT;

UPDATE game_rooms SET access_mode = visibility WHERE access_mode = 'PUBLIC' AND visibility = 'PRIVATE';

CREATE INDEX IF NOT EXISTS idx_rooms_access ON game_rooms(status, access_mode, game_code, created_at DESC);

CREATE TABLE IF NOT EXISTS matchmaking_tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  game_code TEXT NOT NULL REFERENCES games(code),
  mode TEXT NOT NULL DEFAULT 'standard',
  prefer_friends INTEGER NOT NULL DEFAULT 1,
  skill_rating INTEGER NOT NULL DEFAULT 1200,
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'MATCHED', 'CANCELLED', 'EXPIRED')),
  matched_room_id TEXT REFERENCES game_rooms(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_matchmaking_queue ON matchmaking_tickets(game_code, mode, status, created_at ASC);
