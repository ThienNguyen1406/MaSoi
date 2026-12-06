-- Vietnamese games written for Game Hub (packages/shared/src/games/{tienlen,phom,maubinh,oanquan}).
INSERT INTO games (code, name, description, min_players, max_players, enabled, rules_version, sort_order, created_at, updated_at) VALUES
  ('tienlen', 'Tiến lên', 'Tiến lên miền Nam, chặt heo, tới trắng', 2, 4, 1, '1.0.0', 5, 0, 0),
  ('phom', 'Phỏm', 'Ăn bài, hạ phỏm, ít điểm nhất thắng', 2, 4, 1, '1.0.0', 6, 0, 0),
  ('maubinh', 'Mậu binh', 'Xếp 13 lá thành 3 chi, so chi với cả bàn', 2, 4, 1, '1.0.0', 7, 0, 0),
  ('oanquan', 'Ô ăn quan', 'Rải sỏi, ăn dân, ăn quan', 2, 2, 1, '1.0.0', 8, 0, 0);
