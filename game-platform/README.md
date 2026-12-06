# Game Hub

Nền tảng chơi game nhiều người trên trình duyệt: **Caro, UNO, Cờ vua, Ma sói**. Cloudflare Worker + Durable Objects + D1, frontend Next.js (static export).

Spec gốc ở [docs/](docs/), quyết định triển khai và phân quyền file ở [docs/IMPLEMENTATION.md](docs/IMPLEMENTATION.md). Hướng dẫn cho Claude: [CLAUDE.md](CLAUDE.md).

Đây là dự án riêng trong thư mục `game-platform/`, tách khỏi app chia vai Ma Sói ở thư mục gốc repo.

## Chạy local

```
npm install
npm run db:migrate:local      # D1 local
npm run build                 # next build -> apps/web/out
npm run dev                   # wrangler dev, http://localhost:8787
```

Phát triển giao diện có hot reload: để `npm run dev` chạy, mở thêm `npm run dev:web` (http://localhost:3000, /api được proxy sang :8787; đặt `NEXT_PUBLIC_WS_ORIGIN=http://localhost:8787` để WebSocket nối thẳng).

Secrets local nằm trong `apps/server/.dev.vars` (không commit): `TICKET_SECRET`, `SESSION_SECRET`. Muốn bật lại tài khoản khách khi dev: thêm `GUEST_ENABLED=1` (production mặc định `0` trong `wrangler.jsonc`).

## Kiểm tra

```
npm run typecheck
npm test
```

## Cấu trúc

- `packages/shared` — hợp đồng engine (`engine.ts`), giao thức WebSocket (`protocol.ts`), RNG, và engine từng game trong `src/games/<code>/` (thuần TypeScript, không phụ thuộc Cloudflare).
- `apps/server` — Worker: REST `/api/v1` (`src/api`), Durable Object `GameRoom` mỗi phòng (`src/room`), migrations D1.
- `apps/web` — Next.js: trang sảnh/phòng/lịch sử (`src/app`), bàn chơi từng game (`src/games/<code>/View.tsx`).

## Deploy (chưa làm)

Cần tạo D1 `game_platform` thật, điền `database_id` vào `apps/server/wrangler.jsonc`, `wrangler secret put TICKET_SECRET` / `SESSION_SECRET`, rồi `npm run deploy`. Ảnh đại diện lưu trên R2 và đang tắt: bật R2 trong Cloudflare Dashboard, chạy `npx wrangler r2 bucket create game-platform-avatars`, rồi bỏ comment dòng `r2_buckets` trong `apps/server/wrangler.jsonc`. Khi chưa bật, nút tải ảnh tự ẩn. Gửi mail quên mật khẩu: xác minh tên miền `langbeo.click` trên resend.com, rồi `wrangler secret put RESEND_API_KEY` (người gửi là biến `MAIL_FROM` trong `wrangler.jsonc`). Chưa có key thì không gửi mail, quản trị viên vẫn lấy được link đặt lại mật khẩu ở trang `/admin/`. Worker tên `game-platform`, không đụng worker `wolf-ghost` của app Ma Sói.
