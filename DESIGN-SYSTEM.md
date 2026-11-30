# Design system – Ma Sói

Chủ đề: **sơn mài & trống đồng** – dân gian Việt, tối, sang, bí ẩn; nhưng vẫn là dashboard game: dễ đọc trước, trang trí sau. Trang trí chỉ ở 3 chỗ: thẻ vai trò, lưng thẻ, `.divider`. Còn lại yên tĩnh.

## File

`public/css/theme.css` import theo thứ tự: `tokens.css` → `base.css` → `gm.css` → `board.css`.

- `tokens.css`: **chỗ duy nhất có mã màu hex** (và trong data-URI hoa văn).
- `base.css`: component dùng chung (cả `/` và `/gm.html`).
- `gm.css`, `board.css`: màn riêng, chỉ dùng token.
- Font tải trong `<head>` của `index.html` và `gm.html` (Google Fonts, `display=swap`, có subset vietnamese).

## Màu

| Token | Giá trị | Dùng cho |
|---|---|---|
| `--c-bg` | #14110F | nền trang |
| `--c-bg-deep` | #0D0B0A | nền input, khung ảnh, sơn then |
| `--c-surface` | #201A16 | thẻ, modal, banner |
| `--c-surface-2` | #30221C | nổi lên: nút, header modal, toast |
| `--c-surface-3` | #3C2B23 | hover trên surface-2 |
| `--c-primary` / `-hover` / `-deep` | #8F2929 / #A63A32 / #3A1614 | sơn son: nút chính, lỗi nền |
| `--c-secondary` / `-hover` | #426B58 / #4E7D67 | rừng tre: nút phụ |
| `--c-gold` / `-hi` | #C5A15B / #E0C07E | link, focus, brand, viền thẻ |
| `--c-bronze` | #947044 | viền thẻ, modal, hoa văn |
| `--c-indigo` / `-hi` | #283C50 / #3F5A78 | trạng thái bật, "là tôi" |
| `--c-text` / `-hi` | #E8DDC5 / #F5EDDB | chữ chính |
| `--c-text-2` | #B7AA96 | chữ phụ (AA trên mọi surface) |
| `--c-text-3` | #8A7E6E | placeholder, chữ ≥18px không quan trọng |
| `--c-on-gold` | #1E150D | chữ trên nền vàng |
| `--c-border` / `-subtle` / `-strong` | #51402E / #3A2D22 / #7A6040 | viền |
| `--c-success` / `-warning` / `-danger` | #638B67 / #C59A4C / #B7463D | viền, chấm, nền đậm |
| `--c-success-text` / `-warning-text` / `-danger-text` | #9CC39E / #DDB46A / #E8897C | **chữ** trạng thái (đạt AA) |
| `--c-*-soft` (primary, gold, success, warning, danger, indigo) | rgba | nền nhạt của badge/hover |
| `--c-focus`, `--c-focus-ring` | gold, gold 35% | focus |
| `--c-scrim`, `--c-scrim-strong` | đen ấm 78% / 92% | backdrop modal, reveal |
| `--c-glass` | bg 88% | topbar |
| `--c-moon` | kem 7% | ánh trăng radial |

Phe: `--f-villager` #8DB86B (tre), `--f-wolf` #E5705F (son), `--f-neutral` #A99BD6 (chàm tím), `--f-solo` #6FA8C8 (nước sông), `--f-unknown` #D9B45E (thếp). Dùng qua `--fc` (đặt bởi class `.f-<phe>`).

Quy tắc: chữ trạng thái dùng `*-text`, không dùng `--c-danger` làm chữ nhỏ (chỉ ~3.2:1).

**Alias cũ** (giữ để gm.css/board.css không vỡ, code mới đừng dùng): `--black --plum --plum-2 --plum-3 --line --bone --mist --blood --blood-hi --blood-deep --violet --gold --ok --warn --font-display --font-body --font-mono`.

## Chữ

- `--font-serif`: Noto Serif Display (600/700) – tiêu đề, tên vai trò, brand.
- `--font-sans`: Be Vietnam Pro (400–700) – mọi UI và dữ liệu.
- `--font-num` + `font-variant-numeric: var(--num)` – số dạng bảng (điểm, tồn kho, mã PIN).
- Cỡ: `--fs-xs` 12 · `--fs-sm` 14 · `--fs-base` 16 · `--fs-md` 18 · `--fs-lg` 22 · `--fs-xl` 28 · `--fs-2xl` 36 · `--fs-3xl` 48.
- Line-height: `--lh-tight` 1.15, `--lh-snug` 1.3, `--lh-base` 1.55. Weight: `--fw-regular/medium/semibold/bold`. Serif tracking `--ls-serif` .02em.
- Không viết HOA toàn bộ nhãn.

## Khoảng cách, bo góc, bóng, chuyển động, lớp

- `--sp-1..8`: 4 8 12 16 20 24 32 48px.
- `--r-sm` 4 · `--r-md` 8 (nút, input) · `--r-lg` 14 (thẻ, modal) · `--r-pill`.
- `--sh-1` (nhẹ), `--sh-2` (toast), `--sh-3` (thẻ vai trò, modal) – đen ấm.
- `--dur-fast` .12s, `--dur-base` .2s, `--ease`. `prefers-reduced-motion` tắt hết animation.
- `--z-sticky` 20 · `--z-overlay` 60 · `--z-modal` 70 · `--z-toast` 80.
- `--tap` 44px: mọi thứ bấm được cao tối thiểu 44px (trừ `.btn-sm` 36px, chỉ dùng trên desktop GM).
- Hoa văn: `--pattern-dongson` (dải răng cưa + vòng tròn, cao `--pattern-dongson-h` 10px, `repeat-x`), `--pattern-drum` (mặt trống đồng, luôn dùng với opacity thấp). `--moon-cut`: màu lõm của mặt trăng trong lưng thẻ.

## Component (base.css)

| Class | Biến thể / trạng thái |
|---|---|
| `.btn` | `.btn-primary`, `.btn-secondary`, `.btn-danger`, `.btn-ghost`, `.btn-sm`, `.btn-xl`, `.is-on`; `:hover :active :focus-visible :disabled` |
| `.icon-btn` | nút trong suốt ở topbar |
| `.input` (input/select/textarea) | `:hover :focus :disabled`, `[aria-invalid="true"]`; `.field`, `.fields.two` |
| `.fchip.f-<phe>` | chip phe |
| `.badge` | `-ok -bad -warn -info -gold -dead -outline` |
| `.avatar` | `.sm .lg` |
| `.card`, `.surface`, `.surface-2` | khung chung |
| `.divider` | dải trống đồng (dùng trên `<hr>` hoặc `<div>`) |
| `.banner` | `-warn -ok -dead` |
| `.notice`, `.empty` | màn thông báo / trạng thái rỗng |
| `.skeleton`, `.spinner` | đang tải |
| `.rcard` | `.compact`, `.is-dead`, `.f-<phe>`; `.rcard-art/-body/-name/-desc` |
| `.card-back`, `.card-toggle`, `.reveal` | lưng thẻ, lật thẻ |
| `.toast` | `-error -warn -ok -alert` |
| `dialog.modal` | `.wide`; `.modal-head/-body/-actions` |
| `.topbar`, `.brand`, `.conn(.off)`, `.who` | thanh trên |
| `.login`, `.pin-boxes/.pin-box`, `.catalog/.cat-item`, `.fcols/.fcol`, `.hist` | màn người chơi |

Không đổi tên/xóa class hay id: JS dựa vào chúng.

## Responsive

Mobile-first (người chơi dùng điện thoại, GM dùng desktop). Breakpoint đang dùng: 420 (topbar gọn), 560 (roles 2 cột), 640 (form 2 cột), 760, 900 (layout GM). Không cuộn ngang; lề 16px trên phone.

## Thêm màn mới

1. Chỉ dùng token `var(--…)`; **không viết hex/rgba thô** ngoài `tokens.css`. Cần màu mới → thêm token có tên theo vai trò.
2. Dùng lại component sẵn có (`.btn`, `.card`, `.badge`, `.empty`…) trước khi viết class mới.
3. Khoảng cách theo `--sp-*`, bo góc theo `--r-*`, chữ theo `--fs-*`.
4. Tiêu đề serif, nội dung sans. Số dùng `--font-num` + `--num`.
5. Hoa văn trống đồng tối đa một chỗ mỗi màn; không thêm glow/gradient trang trí.
6. Kiểm tra: chữ AA (≥4.5:1), focus nhìn thấy, vùng bấm ≥44px, xem ở 375px và desktop.

## Giao diện sáng (Light UI)

- Chủ đề nằm ở `<html data-theme="light|dark">`, do `public/js/theme.js` đặt (nạp trong `<head>` để không nháy màn hình). Thứ tự ưu tiên: lựa chọn đã lưu (`localStorage.theme`), sau đó theo cài đặt hệ thống (`prefers-color-scheme`).
- Nút 🌙/☀️ `#btn-theme` trên topbar để đổi chủ đề, có cả ở trang người chơi và trang GM.
- Bảng màu sáng "giấy dó & mực" nằm trong khối `:root[data-theme="light"]` cuối `tokens.css`. **Chỉ đổi màu**; spacing, chữ, bo góc giữ nguyên.
- Thẻ vai trò (`.rcard`), lưng thẻ (`.card-back`) và poster mùa giải (`.poster`) là "vật thể sơn mài": luôn giữ màu tối ở cả hai chế độ.
- Chữ trên nền màu đỏ/xanh/chàm dùng `--c-on-primary` (sáng ở cả hai chế độ). Chữ trên huy chương kim loại dùng `--m-ink`.
- Khi thêm màn mới: chỉ dùng token, không viết mã hex, thì màn đó sẽ tự hỗ trợ cả hai chế độ.

## Lớp theo mùa (Noel, Tết, Hè, Thu)

- Mỗi mùa là một file `public/css/season-<tên>.css`, được import cuối `theme.css`. Mọi rule nằm dưới `<html data-season="<tên>">`, nên mùa nào không bật thì không ảnh hưởng gì.

| Mùa | `SEASON` | Ý tưởng |
|---|---|---|
| Noel | `noel` | Rừng thông/tuyết, tuyết rơi, dây đèn, cây thông, lưng thẻ là hộp quà, 🎅 cho hạng 1 |
| Tết | `tet` | Đỏ son & vàng thếp, cành mai treo lì xì, cánh mai/đào rơi, đèn lồng, lưng thẻ là bao lì xì chữ "Lộc", 🧧 cho hạng 1 |
| Hè | `summer` | Chế độ tối: hoàng hôn rực lửa bên bờ biển, đốm nắng ấm. Chế độ sáng: nắng oi trưa hè trên bãi cát, bụi nắng. Sóng biển & sao biển, lưng thẻ là hoàng hôn trên biển, 🕶️ cho hạng 1 |
| Thu | `autumn` | Lá bàng/sấu rơi, trăng rằm, đèn ông sao, lưng thẻ là bánh trung thu, 🌕 cho hạng 1 |

- **Đổi mùa cho mọi người:** sửa hằng `SEASON` ở đầu `public/js/theme.js` (`''` để tắt), rồi deploy.
- **Xem trước mà không ảnh hưởng ai:** thêm `?season=tet` (hoặc `summer`, `autumn`, `noel`) vào URL, ví dụ `/gm?season=autumn`. Dùng `?season=` (để trống) để xem giao diện không có mùa nào.
- **Năm điểm nhấn của mỗi mùa** (mỗi mùa làm theo cách riêng):
  1. Banner chào mùa ở đầu mọi trang: `:is(#app, #main)::before`, cao 120px (84px trên điện thoại).
  2. Bảng màu riêng: thanh trên cùng, tiêu đề chữ chuyển sắc, nút chính.
  3. Khung trên `.panel`, `.card`, `.login section`, chỉ dùng lớp background.
  4. Hình nền lớn.
  5. Hạt rơi.
- **Màu chủ đạo** (để các mùa không lẫn nhau):
  - Noel: xanh thông và đỏ.
  - Tết: đỏ son và vàng thếp.
  - Hè: cam đỏ nắng cháy và xanh biển nhiệt đới.
  - Thu: tím đêm và cam hổ phách.
- **Mỗi mùa gồm:**
  - bảng màu riêng cho cả sáng lẫn tối, mọi màu chữ ≥ 4.5:1
  - hình nền ở góc (trên GM desktop thì nằm dưới sidebar)
  - hạt rơi phía sau nội dung
  - dải trang trí dưới topbar
  - emoji cạnh tên app (ẩn trên điện thoại ≤ 420px)
  - lưng thẻ theo mùa
  - dấu hiệu cho người hạng 1
  - tất cả chuyển động ngừng khi máy bật `prefers-reduced-motion`
- **Thêm mùa mới:** copy một file mùa làm mẫu, đổi tên trong selector, import vào `theme.css`, và thêm tên mùa vào regex trong `theme.js`.

## Ngày lễ tự động (30/4, 2/9)

- `season-april30.css` (Giải Phóng Miền Nam, Thống Nhất Đất Nước) và `season-september2.css` (Quốc Khánh 2/9): nền cờ đỏ sao vàng, vẽ đúng chuẩn (tỉ lệ 2:3, đỏ `#DA251D`, sao vàng `#FFFF00` ở chính giữa, cánh trên thẳng đứng).
- **Tự bật đúng 00:00 giờ Việt Nam** của ngày 30/4 hoặc 2/9 và tự tắt lúc 00:00 hôm sau. Không cần cron hay deploy: `theme.js` kiểm tra ngày theo múi `Asia/Ho_Chi_Minh` khi mở trang. Trang đang mở sẵn (ví dụ trong lúc chơi qua đêm) cũng tự kiểm tra lại mỗi phút.
- Ngày lễ luôn **thắng** `SEASON`. Hết ngày lễ, giao diện quay lại mùa trong `SEASON`.
- Có thể ghi thẳng `'30/4'` hoặc `'2/9'` vào `SEASON` để bật lâu hơn (ví dụ cả tuần lễ).
- Danh sách ngày lễ nằm trong `HOLIDAYS` ở đầu `theme.js`. Thêm ngày khác thì thêm một dòng `'ngày/tháng': 'tên'` vào đó và tạo file CSS tương ứng.
- **Thử trên trình duyệt, không ảnh hưởng ai:**
  - `?date=30/4`, `?date=2/9`: giả như hôm nay là ngày đó.
  - `?season=30/4`, `?season=september2`: xem thẳng một giao diện.
- Test tự động: `test/theme-season.test.js` kiểm tra đúng mốc 00:00 giờ Việt Nam.
