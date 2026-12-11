# Game Hub — Gap Analysis (Master Prompt vs Hiện trạng)

Ánh xạ yêu cầu **Social Gaming Platform** (Phases 1–18 master prompt) lên code đã audit (`GAME_HUB_CURRENT_STATE.md`).

**Chú thích:** ✅ đủ / ⚠️ một phần / 🚧 đang làm dở (spec hoặc UI stub) / ❌ thiếu

---

## Trụ cột sản phẩm

| Trụ cột | Hiện trạng | Gap chính |
|---|---|---|
| 1. Game Discovery | ⚠️ Lobby grid + filter phòng | Tab Featured/Popular/Friends; metadata; search; favorites server-side |
| 2. Social Graph | ⚠️ Friends only | Block, suggestions, search, invitations, activity |
| 3. Instant Play | ✅ Quick match + prefetch | Solo path; game detail page; flow thống nhất `Play Now` |
| 4. Multiplayer | ✅ Room platform | FRIENDS_ONLY rooms; invite API; matchmaking queue |
| 5. Competition | ⚠️ Leaderboard wins | ELO/strategy per game; friends LB; challenges; tournaments |
| 6. Retention & Rewards | ⚠️ Check-in + missions code | Weekly missions; notification khi xong; level system |

---

## Phase 1 — Product vision & navigation

| Yêu cầu | | Ghi chú |
|---|---|---|
| Nav: Home, Games, Friends, Rooms, Tournaments, Missions, Notifications, Profile | ❌ | Chỉ header links rời |
| Desktop sidebar + right rail (friends online, rooms, events) | ❌ | |
| Mobile bottom nav | ❌ | |
| Home feed A–G (welcome, continue, friends activity, recommended, rooms, tournaments, missions) | ❌ | Lobby ≈ A một phần + catalog + rooms |
| Welcome: level, xu, streak, check-in CTA | ⚠️ | Xu/streak ở `/wallet/`, không trên Home |

---

## Phase 2 — Social graph

| Yêu cầu | | Ghi chú |
|---|---|---|
| Friendship states NONE/REQUEST_*/FRIEND/BLOCKED | ⚠️ | Chỉ PENDING/ACCEPTED; không model BLOCKED |
| Search players | ❌ | |
| Spam limits friend request | ✅ | 50 pending |
| Presence ONLINE/IN_GAME/IN_ROOM/AWAY/OFFLINE | ❌ | |
| Presence realtime + heartbeat + privacy | ❌ | Cần DO/KV hoặc Presence DO |
| Invitations (game/room/challenge) + deep link | ❌ | Room code thay invite structured |
| Social activity feed + reactions | ❌ | DO có emoji reaction trong room chat only |

---

## Phase 3 — Instant play & discovery

| Yêu cầu | | Ghi chú |
|---|---|---|
| Giữ catalog + mọi game hiện có | ✅ | |
| Metadata đầy đủ (thumbnail, category, rating…) | ❌ | |
| Discovery tabs + sort/filter/search | ❌ | Chỉ sort lineup client |
| Favorites / recently played server | ⚠️ | Recent = localStorage only |
| Lazy load + skeleton + retry | ✅ | `dynamic()`, prefetch |
| Integration contract chung | ✅ | `GameEngine` + `GameViewProps` |

**Game ưu tiên prompt:**

| Game | Code repo | |
|---|---|---|
| Ludo | `flightchess` (cá ngựa) | ⚠️ tên/marketing |
| UNO | `uno` | ✅ |
| Tiến lên | `tienlen` | ✅ |
| Cờ vua | `chess` | ✅ |
| Xì Dách | `blackjack` / `xidach` | ✅ |

---

## Phase 4 — Multiplayer & rooms

| Yêu cầu | | |
|---|---|---|
| Room PUBLIC/PRIVATE | ✅ | |
| FRIENDS_ONLY / INVITE_ONLY | ❌ | |
| Lifecycle WAITING→…→CLOSED | ⚠️ | Khớp DO, thiếu enum docs đầy đủ trên API |
| Host kick, transfer, reconnect | ✅ | |
| Server authoritative | ✅ | |
| Quick match | ⚠️ | Không skill/region; orphan public rooms |
| Matchmaking expiration/cleanup | ⚠️ | Room TTL có; không queue |

---

## Phase 5 — Competition

| Yêu cầu | | |
|---|---|---|
| Leaderboard global/friends/weekly/tournament | ❌ | Chỉ global per-game by wins |
| Per-game scoring (ELO, win rate…) | ❌ | `rating` column unused |
| Challenges | ❌ | |
| Tournaments (bracket, registration, rewards) | ❌ | |

---

## Phase 6 — Economy

| Yêu cầu | | |
|---|---|---|
| Wallet ledger atomic + idempotent | ✅ | |
| Client không sửa xu | ✅ | |
| Transaction history | ✅ | |
| balance before/after trong row | ❌ | Có thể derive; prompt muốn audit field — optional migration |
| Giữ policy thưởng hiện tại | ✅ | Không đổi số trong plan trừ khi product yêu cầu |
| Real-money | ❌ out of scope | ✅ |

---

## Phase 7 — Missions, achievements, retention

| Yêu cầu | | |
|---|---|---|
| Daily missions | ✅ | 3 daily codes |
| Weekly missions | ❌ | |
| Achievements | ✅ | 6+ achievements |
| Streak check-in | ✅ | |
| UTC vs VN display | ⚠️ | Server VN day cho check-in/mission; document UX timezone |
| Level / XP | ❌ | |

---

## Phase 8 — Notifications

| Yêu cầu | | |
|---|---|---|
| In-app notification center | ❌ | |
| Realtime unread | ❌ | |
| Preferences per group | ❌ | |
| Browser push | ❌ | Đúng yêu cầu “không xin quyền sớm” |

---

## Phase 9 — Share & viral loop

| Yêu cầu | | |
|---|---|---|
| Share routes (`/play/ludo`, `/room/{id}`, profile…) | ⚠️ | Chủ yếu `/room/?id=` |
| Intended destination after login | ⚠️ | Partial `?next=` |
| Invitation expiration + permission | ❌ | |
| No tokens in URL | ✅ | Ticket WS ngắn hạn |

---

## Phase 10 — Admin & analytics

| Yêu cầu | | |
|---|---|---|
| Admin dashboard cơ bản | ✅ | |
| DAU/WAU/MAU, retention, funnel | ❌ | |
| Game analytics events | ❌ | |
| Event schema | ❌ | |

---

## Phase 11–13 — Architecture, DB, API

| Yêu cầu | | |
|---|---|---|
| Giữ Cloudflare stack | ✅ | |
| Module packages (`social/`, `notifications/`…) | ❌ | Monolith lib — **chấp nhận** mở rộng dần |
| Bảng D1 trong prompt (activity, invitations, tournaments…) | ❌ | Chỉ subset |
| `/api/v1/friends` vs `/me/friends` | ⚠️ | Hiện `/me/friends` |
| User-scoped WebSocket events | ❌ | |

**API đã có (tham chiếu):**

- Auth, profile, games, rooms, quick-match, wallet, rewards, friends, matches, leaderboard, reports, admin

**API thiếu (master list):**

- `/presence`, `/invitations`, `/activity`, `/matchmaking` (queue), `/challenges`, `/tournaments`, `/notifications`, `/analytics` (client ingest), `/me` aggregate feed

---

## Phase 14 — UX/UI

| Trang đích | | |
|---|---|---|
| Home Feed | ❌ | Lobby |
| Game Discovery | ⚠️ | Embedded in home |
| Game Detail | ❌ | Jump create/quick |
| Friends | ✅ | |
| Room Browser | ⚠️ | Section on home |
| Room Lobby | ✅ | `/room/` |
| Game Runtime | ✅ | |
| Tournament, Missions page, Notification center, Wallet history | ⚠️ | Wallet có; missions trong wallet |
| Player Profile public | ⚠️ | Stats API; UI hạn chế |
| Admin analytics | ❌ | |

---

## Phase 16 — Security gaps

| Rủi ro | Mức | Mitigation đề xuất |
|---|---|---|
| Không block user | Medium | `user_blocks` + enforce invite/friend/room |
| Invitation spam | Medium | Rate limit + dedup table |
| Replay reward | Low | ✅ idempotency keys |
| Private room join | Low | ✅ ticket + membership |
| Leaderboard cheat | Medium | Chỉ stats từ commitResult |
| WS spoofing actor | Low | ✅ ticket |
| `rewards` full table scan | Low (perf) | Mission counters sau |

---

## Phase 18 — Definition of Done (master) vs today

| Tiêu chí | |
|---|---|
| Hub vẫn hoạt động | ✅ |
| Không mất dữ liệu | ✅ (additive migrations) |
| Đăng nhập một lần | ✅ |
| Khám phá + mở game nhanh | ✅ |
| Kết bạn + mời bạn | ⚠️ / ❌ invite |
| Multiplayer phòng | ✅ |
| Social feed | ❌ |
| Leaderboard | ⚠️ |
| Missions + achievements | ✅ |
| Notification center | ❌ |
| Wallet an toàn | ✅ |
| Responsive | ⚠️ |
| Tests/build | ✅ (cần chạy CI thật mỗi milestone) |

---

## Tóm tắt ưu tiên gap (theo giá trị / phụ thuộc)

1. **IA + Home feed** — định hình sản phẩm, không đòi DB lớn ngay  
2. **Presence + notifications (in-app)** — nền cho social  
3. **Invitations + room sharing** — viral loop  
4. **Blocks + user search** — an toàn social  
5. **Game metadata + discovery** — catalog scale  
6. **Activity feed** — retention narrative  
7. **Friends leaderboard + rating strategies** — competition nhẹ  
8. **Matchmaking queue** — chất lượng multiplayer  
9. **Challenges → Tournaments** — competition nặng  
10. **Analytics + admin metrics** — vận hành  

**Không gap (reuse):** `GameRoom`, `GameEngine`, auth, wallet ledger, friendships core, static export web, admin moderation.