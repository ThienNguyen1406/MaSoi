-- Wallet audit trail (balance_before / balance_after) and privacy-safe product analytics events.

ALTER TABLE wallet_transactions ADD COLUMN balance_before INTEGER;
ALTER TABLE wallet_transactions ADD COLUMN balance_after INTEGER;

CREATE TABLE IF NOT EXISTS analytics_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  user_id TEXT,
  game_code TEXT,
  room_id TEXT,
  day_bucket TEXT NOT NULL,
  meta_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_analytics_day_event ON analytics_events(day_bucket, event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_user_day ON analytics_events(user_id, day_bucket);
CREATE INDEX IF NOT EXISTS idx_analytics_game_day ON analytics_events(game_code, day_bucket, event_type);
