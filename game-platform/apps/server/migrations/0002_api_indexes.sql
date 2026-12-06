-- Indexes for API query patterns (owned by the API agent).
CREATE INDEX IF NOT EXISTS idx_rate_limits_expires ON rate_limits(expires_at);
CREATE INDEX IF NOT EXISTS idx_rooms_host ON game_rooms(host_user_id, status);
CREATE INDEX IF NOT EXISTS idx_stats_leaderboard ON user_statistics(game_code, wins DESC, games_played DESC);
CREATE INDEX IF NOT EXISTS idx_guest_expires ON guest_accounts(guest_expires_at);
