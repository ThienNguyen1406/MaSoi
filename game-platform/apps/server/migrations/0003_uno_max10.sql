-- UNO: allow the official maximum of 10 players (108 cards, 7 each = 70 dealt).
UPDATE games SET max_players = 10, description = 'Bài màu số và chức năng, 2–10 người', updated_at = 0 WHERE code = 'uno';
