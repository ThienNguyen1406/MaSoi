-- One-time password reset tokens. Only HMAC(SESSION_SECRET, token) is stored; created_by NULL = user asked via "Quên mật khẩu".
CREATE TABLE password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_password_resets_user ON password_resets(user_id, used_at);
