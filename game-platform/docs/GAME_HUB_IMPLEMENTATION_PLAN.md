# Game Hub — Kế hoạch triển khai (Social Platform)

Thứ tự ưu tiên khớp master prompt **Milestone 1–5**, map lên file/module thực tế. Mỗi milestone = một hoặc nhiều PR nhỏ; chạy `npm run typecheck && npm test` trước merge.

**Prerequisite:** Đã đọc `GAME_HUB_CURRENT_STATE.md`, `GAME_HUB_GAP_ANALYSIS.md`, `GAME_HUB_TARGET_ARCHITECTURE.md`.

---

## Milestone 1 — Core Social Foundation (ước lượng 2–3 tuần)

### Mục tiêu

Người chơi có **Home feed**, **discovery tốt hơn**, **bạn bè + tìm kiếm + chặn**, **presence cơ bản**, **mời phòng / share link**, không phá multiplayer hiện tại.

### Acceptance criteria

- [ ] Lobby chuyển thành Home với ≥5 section (welcome + xu/streak, continue playing, recommended games, active rooms, missions teaser).
- [ ] Desktop: sidebar nav 8 mục (có thể disable gray Tournaments đến M4).
- [ ] Mobile: bottom nav 5 tab (Home, Games, Friends, Wallet, Profile).
- [ ] `GET /users/search` tìm username (prefix, rate limit).
- [ ] Block user: không gửi friend request / không join invite từ blocked.
- [ ] Invitation tạo phòng: `POST /me/invitations` type `ROOM` → link `/room/?id=` + optional notification row.
- [ ] Presence: ít nhất ONLINE/OFFLINE + IN_GAME (HTTP poll 30s **hoặc** WS PresenceHub nếu kịp).
- [ ] Tất cả game cũ: create/join/quick-match vẫn pass smoke thủ công.

### Database (migrations `0015+`)

| File | Nội dung |
|---|---|
| `0015_user_settings.sql` | `user_settings(user_id, settings_json, ...)` |
| `0016_user_blocks.sql` | `user_blocks(blocker_id, blocked_id, created_at)` |
| `0017_invitations.sql` | `invitations(id, sender_id, receiver_id, type, status, room_id, game_code, expires_at, ...)` |
| `0018_game_catalog_meta.sql` | ALTER `games` ADD category, thumbnail_key, banner_key, est_minutes OR bảng phụ |
| `0019_notifications.sql` | `notifications`, optional `notification_preferences` |
| `0020_presence_snapshot.sql` | `user_presence(user_id, status, game_code, room_id, updated_at)` — optional nếu chỉ memory DO |

### API files

| Tạo/sửa | |
|---|---|
| `apps/server/src/api/feed.ts` hoặc mở rộng `social.ts` | `GET /feed/home` (phase B optional) |
| `apps/server/src/api/users.ts` | search, public profile enhancements |
| `apps/server/src/api/invitations.ts` | CRUD invite |
| `apps/server/src/api/notifications.ts` | list, mark read |
| `apps/server/src/api/presence.ts` | heartbeat + friend batch get |
| `apps/server/src/lib/social/blocks.ts` | enforce helpers |
| `apps/server/src/lib/social/invitations.ts` | |
| `apps/server/src/lib/notifications.ts` | dedup + rate limit |
| `apps/server/src/api/router.ts` | register routes |
| `apps/server/src/api/schemas.ts` | zod bodies |

### Realtime (optional trong M1, khuyến nghị M1.5)

| Tạo | |
|---|---|
| `apps/server/src/presence/PresenceHub.ts` | WS heartbeat |
| `apps/server/wrangler.jsonc` | binding `PRESENCE` |
| `apps/server/src/index.ts` | route `/ws/presence` |

Hook: khi `join-ticket` issued → `IN_GAME`; on `leave` → `ONLINE`.

### Web files

| Tạo/sửa | |
|---|---|
| `apps/web/src/components/platform/PlatformShell.tsx` | sidebar + bottom nav |
| `apps/web/src/components/platform/RightRail.tsx` | friends online stub |
| `apps/web/src/app/page.tsx` | refactor → Home sections |
| `apps/web/src/app/games/page.tsx` | full discovery grid + tabs |
| `apps/web/src/app/games/[code]/page.tsx` | static export: `games/detail` query `?code=` nếu không dynamic segment |
| `apps/web/src/app/notifications/page.tsx` | center |
| `apps/web/src/components/Header.tsx` | slim top bar hoặc deprecate links trùng |
| `apps/web/src/lib/api.ts` | types + helpers |
| `apps/web/src/app/globals.css` | layout platform |

**Lưu ý static export:** dynamic route `[code]` cần `generateStaticParams` cho mọi game enabled — hoặc dùng `/games/?code=uno` client-only (đã dùng pattern room).

### Tests

- `friends.test.ts` + block enforcement cases  
- `invitations.test.ts` expire, accept full room  
- `notifications.test.ts` dedup  
- `router.test.ts` route registration  

### Deployment

- Migrate remote: `npm run db:migrate:remote -w @gp/server`  
- Không đổi secrets; feature flags qua env `SOCIAL_V1=1` nếu cần gradual  

---

## Milestone 2 — Social Multiplayer (1.5–2 tuần)

### Mục tiêu

Quick match **đáng tin**, room browser, mời bạn vào phòng, reconnect messaging, events social khi vào/ra phòng.

### Acceptance criteria

- [ ] `POST /matchmaking/enqueue` + worker/DO ghép 2–4 người theo `gameCode` (timeout 60s).
- [ ] Orphan public empty rooms: alarm đóng phòng WAITING 0 player > 10 phút (DO hoặc cron Worker).
- [ ] Room visibility `FRIENDS_ONLY` (host + friends ACCEPTED).
- [ ] UI room: nút "Mời bạn" → picker friends → invitation.
- [ ] Reconnect banner已有; thêm toast khi friend joins.

### Database

- `0021_room_visibility.sql` — extend CHECK hoặc new column policy  
- `0022_matchmaking_queue.sql` — optional if D1-backed queue  

### Files

- `apps/server/src/lib/matchmaking/` + optional `Matchmaker.ts` DO  
- `apps/server/src/api/rooms.ts` — visibility enum  
- `apps/web/src/app/rooms/page.tsx` — browser  
- `room/GameRoom.ts` — emit internal event on join (không leak secrets)  

### Tests

- Integration: two users enqueue same game → same room  
- Friends-only: stranger 403 on join-ticket  

---

## Milestone 3 — Retention (1–2 tuần)

### Mục tiêu

Weekly missions, activity feed, notifications đầy đủ, reward claim surfaced on Home.

### Acceptance criteria

- [ ] Weekly missions trong `rewards.ts` hoặc config tách `WEEKLY_REWARDS`  
- [ ] `activity_events` ghi khi: match win, achievement claim, level up (nếu có)  
- [ ] `GET /feed/activity` friends-only default  
- [ ] Notification types: mission completed, friend request, invitation  
- [ ] Không duplicate claim rewards  

### Database

- `0023_activity_events.sql`  
- Mission counters **optional** `0024_user_mission_counters.sql` if perf test fails  

### Files

- `apps/server/src/lib/social/activity.ts`  
- Hook `commitResult` → `activity.emit` via `waitUntil`  
- `apps/web` feed components + missions page `/missions/`  

### Tests

- Activity visibility  
- Weekly mission boundary VN midnight  

---

## Milestone 4 — Competition (2–3 tuần)

### Mục tiêu

Friends + global leaderboard per strategy; challenges 1v1; tournament MVP (round-robin hoặc single elimination nhỏ).

### Acceptance criteria

- [ ] Chess ELO (hoặc rating) cập nhật trong `commitResult`  
- [ ] `GET /leaderboard?scope=friends&gameCode=`  
- [ ] Challenges table + accept → tạo private room  
- [ ] Tournament: create, register, play rounds — **không** fake leaderboard  

### Database

- `challenges`, `tournaments`, `tournament_participants`, `tournament_matches`  

### Files

- `apps/server/src/lib/competition/`  
- `apps/web/src/app/tournaments/`, `/leaderboard/` enhance  
- `room/d1.ts` — rating update branch  

---

## Milestone 5 — Analytics & Optimization (ongoing)

### Mục tiêu

DAU/WAU/MAU, retention admin, client analytics ingest, perf.

### Acceptance criteria

- [ ] `analytics_events` + cron rollup  
- [ ] Admin dashboard charts (simple tables OK MVP)  
- [ ] Load test doc + WS stability notes  
- [ ] `rewards` stats query optimized  

### Files

- `apps/server/src/lib/analytics/`  
- `apps/server/src/cron.ts` + wrangler triggers  
- `apps/web/src/lib/analytics.ts` — fire-and-forget beacon  

---

## Ma trận ownership agent (Phase 15 master prompt)

| Agent | Owns (mở rộng từ IMPLEMENTATION.md) |
|---|---|
| 0 Architect | Migrations review, `TARGET_ARCHITECTURE`, router conflicts |
| 1 Social Graph | `lib/social/*`, `api/friends`, `api/invitations`, blocks migrations |
| 2 Presence & Realtime | `PresenceHub`, `api/presence`, `index.ts` WS routes |
| 3 Discovery & Home | `apps/web` platform shell, home, games pages, catalog meta |
| 4 Multiplayer | `matchmaking`, `rooms.ts`, `GameRoom` hooks minimal |
| 5 Economy | `rewards.ts` weekly, wallet UI tie-in |
| 6 Competition | `competition/*`, leaderboard, tournaments |
| 7 Frontend | `components/platform`, CSS, responsive |
| 8 QA | vitest + manual matrix Phase 18 |

**Quy tắc:** một PR không sửa `GameRoom.ts` + `page.tsx` + migration cùng lúc trừ integration owner.

---

## Danh sách file “first PR” đề xuất (M1.1 — chỉ UI + compose)

Không migration — giảm rủi ro:

1. `PlatformShell.tsx` + nav routes placeholder  
2. Refactor `page.tsx` sections dùng API hiện có (`/me/wallet`, `/me/rewards`, `/rooms`, `/matches/history`)  
3. `games/page.tsx` tách grid từ home  
4. `docs/API_SPEC.md` — note `/invite` chưa có, `/me/friends` thực tế  

Sau đó M1.2 migrations blocks + search.

---

## Regression checklist (mỗi milestone)

```text
npm run typecheck
npm test
npm run build
# manual: register → create UNO room → second browser join → play → finish → history + stats
# manual: check-in + claim daily mission
# manual: friend request accept
```

---

## Rủi ro & rollback

| Rủi ro | Giảm thiểu |
|---|---|
| Migration fail production | Test local D1; backup; additive only |
| Presence DO cost | HTTP poll MVP; shard later |
| Static export nav refactor breaks SEO | Giữ `/` là Home |
| Admin redirect blocks testing | `?admin=0` dev flag trong Header (optional) |
| Spec drift | Update 4 docs này + API_SPEC per milestone |

---

## Sau Phase 0 (trạng thái hiện tại — Hoàn thành Milestones 1–5)

**Đã triển khai & kiểm thử:**
- **D1 Migrations `0015`–`0022` (additive, backward-compatible):** `user_blocks`, `user_settings`, `invitations`, `notifications`, `user_presence`, `activity_events`/`reactions`/`comments`, `game_favorites`, `recent_games`, catalog metadata, `game_rooms.access_mode` & `password_hash`, `matchmaking_tickets`, `challenges`, `tournaments`/`tournament_participants`/`tournament_matches`, `wallet_transactions.balance_before`/`balance_after`, `analytics_events`.
- **Social Graph & Realtime:** Friendship states, friend suggestions, search with relationship status, blocking enforcement, privacy-aware presence (`ONLINE`/`IN_GAME`/`IN_ROOM`/`AWAY`/`OFFLINE`), room/game invitations, social activity feed with reactions & comments, 10-type notification center with category preferences & dedup.
- **Instant Play, Discovery & Rooms:** Enriched catalog API + `/games/` tabs/search/sort/favorites + `/play/?game=` shareable Game Detail page, `PUBLIC`/`FRIENDS_ONLY`/`INVITE_ONLY`/`PRIVATE` rooms + optional password, host `room.kick` & `room.transfer_host`, matchmaking queue (`/matchmaking/enqueue`), lazy-loaded boards with `GameErrorBoundary` retry.
- **Economy, Retention & Competition:** Atomic wallet ledger audit (`balance_before`/`balance_after`), daily/weekly/social missions, achievements, deterministic Level/XP, Chess/Caro ELO rating updates in `commitResult`, Global/Friends × Weekly/Monthly/All-time leaderboards, 1v1 Challenges with head-to-head record, real Single Elimination & Round Robin Tournaments with automated bracket progression & idempotent coin payouts.
- **Analytics & Admin:** Privacy-safe `/analytics/events` ingest + `/admin/analytics` (DAU/WAU/MAU, concurrent players, D1/D7 retention, match completion, invite conversion, coin economy).
- **UI/UX:** Unified modern dark-obsidian + warm gold/coral social gaming design system (`globals.css`, `platform.css`, `home.css`, `room.css`), responsive Desktop (sidebar + top bar + right rail) & Mobile (top bar + 5-tab bottom dock).

### Quy trình Deploy & Rollback (Production)

```bash
# 1. Kiểm tra typecheck + toàn bộ test + static export
cd game-platform
npm run typecheck
npm test
npm run build

# 2. Áp dụng migration additive lên D1 production (không xóa dữ liệu cũ)
npm run db:migrate:remote -w @gp/server

# 3. Deploy Cloudflare Worker + Static Assets
npm run deploy
```

**Rollback:**
- Worker rollback: `wrangler rollback` trong `game-platform/apps/server` (khôi phục bản deploy Worker + static assets trước đó trong vài giây).
- D1 schema: mọi migration `0015`–`0022` đều là additive (`CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ADD COLUMN` có giá trị mặc định), nên Worker phiên bản trước vẫn chạy tương thích hoàn toàn mà không cần drop bảng hay mất dữ liệu.