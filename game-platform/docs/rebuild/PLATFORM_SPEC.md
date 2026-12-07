# Platform: ví và điểm danh (Phase 1)

Xu là điểm ảo: không nạp, rút, đổi thưởng, cược.

## DB
- `wallet_transactions(id, user_id, amount, type, reference_id, idempotency_key UNIQUE, created_at)`
- Số dư = `SUM(amount)`. Không có cột balance nên không thể lệch với sổ giao dịch.
- Một ngày một lần điểm danh nhờ `idempotency_key = checkin:<userId>:<YYYY-MM-DD>` (giờ Asia/Ho_Chi_Minh, do server tính).
  Lịch sử điểm danh là các giao dịch `type = 'CHECKIN'`, `reference_id` là ngày.

## API
- `GET /api/v1/me/wallet` → `{ balance, transactions, checkin: { today, claimed, streak, nextReward } }`
- `POST /api/v1/me/checkin` → cùng dạng, thêm `reward` (0 nếu đã nhận). Không nhận body.
- Chỉ tài khoản đăng ký (khách bị từ chối).

## Thưởng
Ngày thứ 1..7 của chuỗi: 100, 120, 140, 160, 180, 200, 300. Sau đó giữ 300.

## Phase 1 còn lại
Nhiệm vụ, thành tựu, bạn bè.

## Nhiệm vụ và thành tựu (đã làm)
- Danh mục nằm trong `apps/server/src/lib/rewards.ts`; tiến độ tính từ trận `FINISHED` có từ 2 người; "đã nhận" là giao dịch ví. Không cần bảng riêng.
- `GET /api/v1/me/rewards`, `POST /api/v1/me/rewards/:code/claim` (server tự kiểm tra tiến độ).
- Nhiệm vụ ngày chưa nhận sẽ mất khi qua 0 giờ Việt Nam. 

## Bạn bè (đã làm)
- Bảng `friendships`, mỗi cặp một dòng. Gửi lời mời theo tên đăng nhập; gửi ngược lại lời mời đang chờ là chấp nhận. Tối đa 50 lời mời đang chờ.
- `GET|POST /api/v1/me/friends`, `POST /me/friends/:userId/accept`, `DELETE /me/friends/:userId` (từ chối, hủy lời mời, xóa bạn).
- Chưa có: trạng thái online, chặn người dùng, mời vào phòng.
