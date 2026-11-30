-- Last leaderboard read from the Sheet's Profile tab (one row), so /api/board answers from D1 instead of waiting on Google.
CREATE TABLE board_cache (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL, at INTEGER NOT NULL);
