-- Per-game 3-digit code each player picks; needed to see their role again. pin_fails locks it after too many wrong tries.
ALTER TABLE session_players ADD COLUMN pin TEXT;
ALTER TABLE session_players ADD COLUMN pin_fails INTEGER NOT NULL DEFAULT 0;
