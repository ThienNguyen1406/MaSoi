-- Avatar images live in D1 (R2 is not enabled on the account). Key = user_profiles.avatar_key, `<userId>/<32 hex>`.
-- The browser crops to 256 px before upload and the server caps a file at 512 KB, well under D1's row limit.
CREATE TABLE avatar_images (
  key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  content_type TEXT NOT NULL,
  data BLOB NOT NULL,
  created_at INTEGER NOT NULL
);
