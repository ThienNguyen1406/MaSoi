-- The group voted for ten games; the rest are hidden, not deleted (admin can turn any back on).
UPDATE games SET enabled = 0 WHERE code NOT IN
  ('tienlen', 'monopoly', 'flightchess', 'blackjack', 'exploding-kittens', 'texas', 'domino', 'mahjong-cantonese', 'uno', 'caro');
