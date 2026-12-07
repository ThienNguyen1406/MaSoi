-- A game's Bonus can go to several players, and several players can be Thẩm Phán in one game (the role is passed on).
-- Both are per-player flags, written to the Sheet's BONUS and "THẨM PHÁN ⚖️" columns. sessions.bonus_player_id is no
-- longer read; its old single bonus is copied into the new flag.
ALTER TABLE session_players ADD COLUMN bonus INTEGER NOT NULL DEFAULT 0;
ALTER TABLE session_players ADD COLUMN judge INTEGER NOT NULL DEFAULT 0;
UPDATE session_players SET bonus = 1
  WHERE EXISTS (SELECT 1 FROM sessions s WHERE s.id = session_players.session_id AND s.bonus_player_id = session_players.player_id);
