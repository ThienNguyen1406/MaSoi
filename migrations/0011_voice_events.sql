-- Audit trail for voice chat: who joined/left and when. Never SDP, audio, tokens or heartbeats.
CREATE TABLE voice_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER,
  who TEXT NOT NULL,                 -- 'gm' | 'assist' | 'p:<player id>'
  event TEXT NOT NULL CHECK (event IN ('join','leave')),
  at INTEGER NOT NULL
);
CREATE INDEX voice_events_at ON voice_events(at);
