-- Seats and room chat for the voice room. Seat 1 is always the GM and is never stored.
ALTER TABLE sessions ADD COLUMN seat_count INTEGER NOT NULL DEFAULT 30;

CREATE TABLE voice_seats (
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  seat INTEGER NOT NULL,
  who TEXT NOT NULL,                 -- 'p:<player id>'
  PRIMARY KEY (session_id, seat),
  UNIQUE (session_id, who)
);

CREATE TABLE chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  who TEXT NOT NULL,                 -- 'gm' | 'assist' | 'p:<player id>'
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX chat_messages_session ON chat_messages(session_id, id);
