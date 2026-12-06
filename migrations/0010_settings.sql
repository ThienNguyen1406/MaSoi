-- Small key/value settings changed from the GM page. 'assist_password' = PBKDF2 hash of the assistant GM's password;
-- its updated_at is stamped in assistant cookies, so changing the password logs every assistant out.
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL);
