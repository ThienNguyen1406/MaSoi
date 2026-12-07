-- Xì dách now uses Vietnamese rules (2-8 players); Domino is new.
UPDATE games SET description = 'Xì dách Việt Nam: xì bàn, ngũ linh, xoay vòng làm cái', min_players = 2, max_players = 8, rules_version = '2.0.0' WHERE code = 'blackjack';

INSERT INTO games (code, name, description, min_players, max_players, enabled, rules_version, sort_order, created_at, updated_at) VALUES
  ('domino', 'Domino', 'Nối quân cùng số, hết quân trước thắng', 2, 4, 1, '1.0.0', 9, 0, 0);
