# Cleanup plan (Phase 0, 2026-12-07)

## Hiện trạng
- npm workspaces: `packages/shared` (engine), `apps/server` (Worker + `GameRoom` DO + D1), `apps/web` (Next.js static export).
- Đã có: đăng ký/đăng nhập, phiên, hồ sơ, quên mật khẩu, phòng, WebSocket, lịch sử trận, thống kê, admin, rate limit, audit log.
- Chưa có: ví xu, điểm danh, nhiệm vụ, thành tựu, bạn bè, matchmaking, e2e test, lint.
- D1 production có **dữ liệu thật** (backup `backups/game_platform-2026-12-07.sql`, ngoài git). Chỉ thay đổi bằng migration cộng thêm.

## Giữ
`apps/server`, `apps/web`, `packages/shared`, toàn bộ migrations, backups, hai file `docs/VOICE_*.md` chưa commit, app Ma Sói ngoài `game-platform/`.

## Viết mới / thay
| Việc | Lý do |
|---|---|
| Xì dách theo luật Việt Nam | `blackjack` hiện là Blackjack quốc tế |
| Domino | chưa có |
| Ví, điểm danh, nhiệm vụ, thành tựu, bạn bè, matchmaking | chưa có |

## Xóa (chưa thực hiện, chỉ xóa khi bản thay thế đã qua test)
- `vendor/blackjack.cjs`, `games/blackjack.ts`, renderer và theme blackjack: khi Xì dách mới chạy.
- `quizrace-q-a.cjs`, `quizrace-q-b.cjs` ở gốc `game-platform/`: cần xác nhận không script nào dùng.

## Ẩn, không xóa
Game ngoài danh sách phát hành: `enabled = 0` bằng migration mới.
