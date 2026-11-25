# Ma Sói – quản lý chia role

Player: `/` · Quản trò: `/gm.html`. Thiết kế & quy tắc: [CONTRACT.md](CONTRACT.md).

## Chạy local
```
npm install
npm run db:migrate:local
npm run dev          # http://localhost:8787  (GM: admin / mật khẩu trong .dev.vars)
npm test             # unit test Google Sheets
node test/smoke.mjs  # test end-to-end, cần dev server đang chạy + DB mới
                     # ⚠ có key Google trong .dev.vars thì smoke test GHI vào Sheet → luôn chạy trên DB riêng + bản sao Sheet:
                     #   npx wrangler d1 migrations apply ma_soi --local --persist-to .wrangler/test-state
                     #   npx wrangler dev --persist-to .wrangler/test-state --var SHEET_ID:<id bản sao Sheet>
```
Mẹo test 2 vai trên cùng máy: mở GM ở `localhost:8787`, người chơi ở `127.0.0.1:8787` (cookie tách riêng).

## Deploy Cloudflare
1. `npx wrangler d1 create ma_soi` → dán `database_id` vào `wrangler.toml`.
2. `npm run db:migrate:remote`
3. Secrets: `npx wrangler secret put GM_PASSWORD`, `AUTH_SECRET` (chuỗi ngẫu nhiên dài), `GOOGLE_SA_EMAIL`, `GOOGLE_SA_KEY`.
4. `npm run deploy` → worker `wolf-ghost` (bản chính duy nhất).

Địa chỉ cũ `ma-soi.lumen-presence.workers.dev` chỉ chuyển hướng sang `wolf-ghost` (thư mục `redirect-ma-soi/`, không DB, không cron). Đừng chạy `npm run deploy` với `--name ma-soi` nữa.

## Google Sheets / Drive
- Tạo Service Account trên Google Cloud, bật **Sheets API** + **Drive API**, tạo key JSON.
  `GOOGLE_SA_EMAIL` = `client_email`, `GOOGLE_SA_KEY` = `private_key`.
- Share Sheet cho email service account quyền **Editor**, thư mục ảnh role quyền **Viewer**.
- Tab dùng: `Profile` (người chơi), `Winter Season - 2026` (kết quả), `Main` (role). Đổi mùa giải → sửa `RESULTS_TAB` trong `wrangler.toml`.
- Người chơi trong `Profile` chưa có emoji được nhập với emoji tạm `❔` (đăng nhập bằng tên); khi quản trò sửa emoji, ô Emoji trên Sheet được điền.
- Service account: `ma-soi-sync@ma-soi-515602.iam.gserviceaccount.com` (project Google Cloud `ma-soi-515602`).
- Sao lưu: D1 có Time Travel (khôi phục 30 ngày) + nút xuất CSV trong trang quản trò.
