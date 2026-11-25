-- The game's couple (at most one per game = 0 or 2 flagged members): when one dies, the other dies too.
ALTER TABLE session_players ADD COLUMN couple INTEGER NOT NULL DEFAULT 0;
