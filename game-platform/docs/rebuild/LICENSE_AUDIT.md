# License audit (2026-12-07)

| Nguồn | License | Copyright | Commit | Ghi chú |
|---|---|---|---|---|
| ThachHuynhIT/be_game | Apache-2.0 | để trống trong LICENSE | dbc146b | từ điển Viet74K trong repo là GPL-2.0: không lấy |
| nawawwow/uno-game-js | MIT | 2026 ahmadmcer | 17779cf | UI UNO đã port, đã ghi trong THIRD_PARTY_NOTICES |
| Jarjis-Alam/ludo-3d-multiplayer (đổi tên thành Chakra) | MIT | 2026 Jarjis Alam | 48e00b8 | nhạc nền và hình không rõ nguồn: không lấy asset |
| jhlywa/chess.js | BSD-2-Clause | 2025 Jeff Hlywa | d43e668 | đang dùng bản npm 1.4.0 |
| Steellgold/blackjack | MIT | 2025 Gaëtan H | d449ad6 | nguồn asset không nêu; luật quốc tế, không cần port |
| GameNest (đang vendor) | Apache-2.0 | xem NOTICE | 2088a9d | nội dung/asset từng game chưa được rà riêng |

Chưa kiểm tra cây file của các repo tham khảo. Hiện không port thêm code nào.

## Dependencies runtime (`npm audit --omit=dev`: 0 lỗ hổng)
MIT, Apache-2.0, BSD, ISC, 0BSD, CC-BY-4.0 (caniuse-lite), LGPL-3.0 (libvips của `sharp`, do Next kéo theo; bản static export không phân phối nó).
