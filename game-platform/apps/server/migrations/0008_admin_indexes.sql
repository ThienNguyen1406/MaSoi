-- Keyset paging for the admin dashboard's user and match lists.
CREATE INDEX IF NOT EXISTS idx_users_created ON users(created_at, id);
CREATE INDEX IF NOT EXISTS idx_matches_created ON matches(created_at, id);
