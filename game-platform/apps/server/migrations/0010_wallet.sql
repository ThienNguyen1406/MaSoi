-- Virtual coins (docs/rebuild/PLATFORM_SPEC.md). Balance is always SUM(amount); rows are never updated.
CREATE TABLE wallet_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  type TEXT NOT NULL,
  reference_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_wallet_user ON wallet_transactions(user_id, type, created_at);
