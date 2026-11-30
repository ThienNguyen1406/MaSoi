-- Small read-through cache for Sheet tabs that are shown as-is (e.g. the rules tab), so pages don't wait on Google.
CREATE TABLE sheet_cache (key TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL);
