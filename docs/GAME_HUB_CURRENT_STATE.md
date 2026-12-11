# Game Hub — Hiện trạng repository (Phase 0 Audit)

**Ngày audit:** 2025-12-11  
**Phạm vi:** `game-platform/` (monorepo độc lập, tách khỏi app Ma Sói ở root repo)  
**Nguồn đối chiếu:** code thực tế, migrations D1, `docs/*`, `docs/rebuild/PLATFORM_SPEC.md`

---

## 1. Cấu trúc monorepo

| Thành phần | Đường dẫn | Vai trò |
|---|---|---|
| Workspaces root | `game-platform/package.json` | npm workspaces: `packages/*`, `apps/*` |
| Shared engines | `packages/shared` | `GameEngine`, protocol WS, RNG, ~12 engine first-party + GameNest + GameHub24 |
| API + realtime | `apps/server` | Cloudflare Worker, D1, Durable Object `GameRoom` |
| Frontend | `apps/web` | Next.js **static export** (`output: 'export'`), client-only pages |
| Tài liệu spec | `game-platform/docs/` | PRD, ARCHITECTURE, API_SPEC, DATABASE (một phần lệch schema thực) |

**Stack triển khai (đang chạy):**

- Worker `game-platform` → `game.langbeo.click` (`apps/server/wrangler.jsonc`)
- D1 `game_platform` (14 migrations, `0001`–`0014`)
- Một DO class `GameRoom` / một phòng active
- Static assets từ `apps/web/out` (sau `npm run build`)
- **Không** R2 (avatar trong D1 `avatar_images`, max 512 KB)
- **Không** package tách `social/`, `wallet/` — logic nằm trong `apps/server/src/lib/*`

**Lệnh chuẩn:** `npm install`, `npm run db:migrate:local`, `npm run build`, `npm run dev` (:8787), `npm run dev:web` (:3000 proxy API), `npm test` (vitest), `npm run typecheck`.

---

## 2. Authentication & session

| Khả năng | Trạng thái | Ghi chú |
|---|---|---|
| Đăng ký / đăng nhập | ✅ | PBKDF2-SHA256, cookie `gp_session`, hash trong `user_sessions` |
| Guest | ✅ (có thể tắt) | `GUEST_ENABLED`; production mặc định `0` |
| Refresh / logout | ✅ | Token rotation |
| Link guest → registered | ✅ | Giữ user id |
| Quên mật khẩu | ✅ | Resend (optional secret); admin cấp link |
| CSRF | ✅ | Header `x-gp-csrf: 1` trên write |
| Rate limit | ✅ | IP (auth, room code), user writes, `rate_limits` D1 |
| Ban | ✅ | `user_bans`, revoke sessions |

**API:** `apps/server/src/api/auth.ts`, `lib/session.ts`, `lib/auth.ts`.

**Chưa có:** OAuth bên thứ ba, 2FA, device management, intended-destination sau login (deep link queue).

---

## 3. User profile

| Khả năng | Trạng thái |
|---|---|
| `display_name`, `bio`, `locale` | ✅ |
| Avatar upload (D1 bytes) | ✅ migration `0014` |
| Public profile + statistics | ✅ `GET /users/:id/profile`, `/statistics` |
| `user_settings` (privacy, notifications) | ❌ |
| Level / XP hệ thống | ❌ |
| Username discovery (search) | ❌ (chỉ kết bạn bằng exact username) |

---

## 4. Game catalog

**Nguồn sự thật:** bảng D1 `games` + registry `packages/shared/src/games/index.ts` + views `apps/web/src/games/index.ts` + row `enabled`.

**Engine đăng ký trong code (không đủ = game không chơi được dù có row D1):**

- First-party: `caro`, `uno`, `chess`, `werewolf`, `tienlen`, `phom`, `maubinh`, `oanquan`, `flightchess`, `domino`, `blackjack` (alias `xidach`), `monopoly`
- GameNest: nhiều party/board/card (iframe `gamenest/View.tsx`)
- GameHub24: `baucua`, `dotsandboxes`, `gunnywars`, `irokaruta`, `maze`, `parabox`

**Metadata catalog hiện tại (mỗi game):** `code`, `name`, `description`, `min_players`, `max_players`, `enabled`, `rules_version`, `sort_order`.  
**Chưa có trong DB:** category, thumbnail/banner URL, rating, popularity, play time, difficulty, active player count, version riêng `game_versions`.

**API:** `GET /api/v1/games`, `GET /games/:code` (`social.ts`).

**Ludo:** không có code `ludo` riêng; **cờ cá ngựa** tương đương sản phẩm là `flightchess` (engine + UI riêng).

---

## 5. Game engine & integration contract

**Hợp đồng:** `packages/shared/src/engine.ts` + `protocol.ts` + `docs/GAME_CONTRACTS.md`, `docs/IMPLEMENTATION.md`.

- Engine thuần TS, server authoritative qua `GameRoom`
- GameNest: adapter `gamenest/adapter.ts`, UI iframe
- Dynamic import UI: `apps/web/src/games/index.ts` (`next/dynamic` + `prefetchGameView`)

**Tests:** vitest rải rác theo game (`*.test.ts`); `playthrough.test.ts` GameNest; router/profile/wallet/friends tests phía server.

---

## 6. Rooms & multiplayer

| Khả năng | Trạng thái |
|---|---|
| Tạo phòng PUBLIC/PRIVATE | ✅ |
| Mã phòng 6 ký tự, TTL 2h | ✅ |
| Join ticket HMAC 60s, WS `/ws/rooms/:id?ticket=` | ✅ |
| Ready / start / leave / host transfer / rematch | ✅ (trong DO) |
| Chat trong phòng (50 msg/channel, DO only) | ✅ |
| Reconnect, state version, hibernation | ✅ (`GameRoom.ts`) |
| Spectator (một số game) | ⚠️ theo engine |
| Quick match | ⚠️ **minimal** — join phòng PUBLIC còn chỗ hoặc tạo mới; không queue, không skill |
| Room types FRIENDS_ONLY / INVITE_ONLY | ❌ (chỉ PUBLIC/PRIVATE) |
| Password phòng | ❌ |
| `POST /rooms/:id/invite` | ❌ (API_SPEC ghi nhưng **chưa implement**; mã phòng = invite) |

**D1:** `game_rooms`, `room_players` — DO cập nhật status, player_count, match commit.

**Lifecycle thực tế:** `WAITING` → … → `PLAYING` → `FINISHED`; terminal `CANCELLED`, `EXPIRED` (ARCHITECTURE.md).

---

## 7. Match history & leaderboard

| Khả năng | Trạng thái |
|---|---|
| `matches`, `match_players`, `result_json` | ✅ commit idempotent từ DO |
| Lịch sử cá nhân | ✅ `GET /matches/history` |
| Chi tiết ván | ✅ `GET /matches/:matchId` (ẩn ván chưa xong với người ngoài) |
| `user_statistics` (wins/losses/draws) | ✅ cập nhật khi finish |
| Cột `rating` / ELO | ⚠️ **schema có, code không ghi** |
| Leaderboard | ⚠️ `ORDER BY wins DESC` per `gameCode` — không friends-only, không weekly |
| `match_events` (replay) | ❌ không migration |

---

## 8. Wallet, check-in, missions, achievements

| Khả năng | Trạng thái |
|---|---|
| Ledger `wallet_transactions` | ✅ SUM = balance |
| Check-in daily (VN timezone) | ✅ streak + thưởng 100–300 |
| Missions / achievements | ✅ **code-defined** `lib/rewards.ts`, không bảng riêng |
| Claim idempotent | ✅ wallet `idempotency_key` |
| Guest dùng ví | ❌ `requireMember` — chỉ REGISTERED |
| Weekly missions | ❌ chỉ daily trong `REWARDS` |
| Social missions (mời bạn) | ❌ |

**API:** `/me/wallet`, `/me/checkin`, `/me/rewards`, `/me/rewards/:code/claim`.

---

## 9. Social graph (friends)

| Khả năng | Trạng thái |
|---|---|
| Gửi / accept / remove | ✅ bảng `friendships` (canonical pair `user_a < user_b`) |
| Incoming / outgoing lists | ✅ |
| Max 50 pending gửi đi | ✅ |
| Gửi ngược = accept | ✅ |
| Block | ❌ |
| Friend suggestions | ❌ |
| Tìm user (search) | ❌ |
| Trạng thái BLOCKED trong prompt | ❌ |

**Chưa có:** invitations vào phòng, challenges, activity feed.

---

## 10. Presence, notifications, activity

| Hệ thống | Trạng thái |
|---|---|
| Global presence (ONLINE/IN_GAME) | ❌ |
| Per-room presence | ✅ implicit qua WS trong DO |
| Notification center | ❌ |
| Realtime social events (friend accepted) | ❌ |
| Activity feed | ❌ |
| WebSocket user channel | ❌ (chỉ room-scoped) |

---

## 11. Competition (tournaments, challenges)

| Khả năng | Trạng thái |
|---|---|
| Tournament | ❌ |
| Challenge 1v1 có hạn | ❌ |
| Bracket / registration | ❌ |

---

## 12. Share & deep links

| Route | Trạng thái |
|---|---|
| `/room/?id=` | ✅ |
| Join by code | ✅ |
| `/play/:game`, `/profile/:username`, `/tournament/:id` | ❌ |
| OG metadata / preview | ⚠️ minimal Next metadata trên layout |
| Post-login redirect (`?next=`) | ⚠️ một số trang (friends, login) |

---

## 13. Admin & analytics

| Khả năng | Trạng thái |
|---|---|
| Admin UI `/admin/*` | ✅ games, users, rooms, matches, reports |
| Ban, purge guests, reset password | ✅ |
| `GET /admin/metrics/summary` | ⚠️ counts cơ bản (users, active rooms, matches, reports, bans) |
| DAU/WAU/MAU, retention, funnel | ❌ |
| `analytics_events` | ❌ |
| Admin auto-redirect | ✅ user `ADMIN` bị đẩy khỏi lobby (`Header.tsx`) |

---

## 14. Frontend UX (so với vision “social platform”)

**Navigation hiện tại** (`Header.tsx`): Ví xu, Bạn bè, Lịch sử, Xếp hạng — không có Home feed, Games tab riêng, Rooms, Tournaments, Missions, Notifications.

**Trang có:** `/` (lobby = catalog + phòng + quick play), `/create/`, `/room/`, `/history/`, `/leaderboard/`, `/wallet/`, `/friends/`, `/profile/`, `/login/`, admin.

**Home (`page.tsx`):** đã có recent games (localStorage), quick match, public rooms poll 15s, skeleton cards, prefetch game bundles — **chưa** welcome header (xu/streak), friends activity, missions widget, tournaments.

**Design:** CSS custom (`globals.css`, `home.css`, `theme-pop.css`) — lacquer/warm identity; **không** Tailwind/shadcn (docs rebuild nói hoãn).

**Mobile:** responsive CSS, **chưa** bottom navigation riêng.

---

## 15. Bảo mật & phân quyền (tóm tắt)

**Đã có:**

- Server-side session, admin role re-check
- Join ticket, không tin client playerId trên WS
- Engine validate mọi action
- CSRF, rate limits, ban enforcement
- Error envelope + request id

**Thiếu / spec chưa khớp code:**

- Room invite API, blocks, private profile settings
- Global WS auth channel
- Analytics PII policy chưa có schema
- `docs/DATABASE.md` friendships schema **khác** migration `0011` (requester/addressee vs user_a/user_b)

---

## 16. Hiệu năng & rủi ro vận hành

- `rewards.ts` quét **toàn bộ** lịch sử match user mỗi lần xem rewards — đủ MVP, cần counter khi scale
- Leaderboard không cache snapshot — query trực tiếp `user_statistics`
- Quick match có thể tạo phòng rỗng (host alone) — chưa expiration queue riêng
- Một Worker + DO per room: phù hợp quy mô cộng đồng; matchmaking central cần DO hoặc D1 coordination cẩn thận
- GameNest iframe: tải lazy tốt; catalog lớn vẫn ổn

---

## 17. Tài liệu vs code (drift cần theo dõi)

| Tài liệu | Drift |
|---|---|
| `API_SPEC.md` | `POST .../invite`, một số WS event names khác `IMPLEMENTATION.md` |
| `DATABASE.md` | friendships, blocks, chat_messages — chưa migrate hết |
| `docs/rebuild/CLEANUP_PLAN.md` | lỗi thời (wallet/friends đã có) |
| `README.md` | vẫn liệt kê 4 game đầu; production đã nhiều hơn |

---

## 18. Kết luận audit ngắn

Game Hub **đã là nền tảng multiplayer browser hoàn chỉnh ở lõi**: auth, catalog, phòng DO, engine modular, lịch sử, admin, ví + retention cơ bản, bạn bè tối thiểu.

**Chưa phải** social gaming platform theo 6 trụ cột master prompt: thiếu presence toàn cục, feed, notifications, invitations/challenges, tournaments, analytics sản phẩm, navigation/IA social, metadata catalog phong phú, matchmaking thật, và nhiều bảng D1 trong thiết kế đích.

**Nguyên tắc nâng cấp:** mở rộng trên Worker + D1 + DO hiện có; không thay engine; migration additive; API `/api/v1` tương thích ngược.