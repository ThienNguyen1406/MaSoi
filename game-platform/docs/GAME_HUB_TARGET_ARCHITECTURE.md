# Game Hub — Kiến trúc đích (Social Gaming Platform)

Mở rộng kiến trúc **đang chạy** (`docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION.md`). Không thay Worker/DO/D1 stack; không rewrite engine.

---

## 1. Nguyên tắc

1. **Server authoritative** — luật, kết quả, xu, leaderboard chỉ từ backend/DO.  
2. **Additive schema** — migration mới, không drop dữ liệu live.  
3. **Realtime tách lớp** — phòng game = `GameRoom` DO (giữ nguyên); presence/notifications = kênh riêng.  
4. **D1 = nguồn sự thật quan hệ**; không ghi burst WS vào D1.  
5. **Small modules** — bắt đầu trong `apps/server/src/lib/<domain>/`, tách `packages/*` khi có ≥2 consumer hoặc test boundary rõ.  
6. **API versioning** — tiếp tục `/api/v1`; breaking change → `v2` hoặc field optional.  
7. **Tiếng Việt** — message user-facing; code/error codes English snake.

---

## 2. Sơ đồ logic (mục tiêu)

```mermaid
flowchart TB
  subgraph clients [Web Static Export]
    Home[Home Feed]
    Games[Game Discovery]
    RoomUI[Room / Game View]
  end

  subgraph worker [API Worker game-platform]
    API[REST /api/v1]
    Auth[Session Auth]
    Social[Social Services]
    Econ[Wallet / Missions]
    Catalog[Games / Rooms metadata]
  end

  subgraph realtime [Durable Objects]
    GR[GameRoom per roomId]
    PS[PresenceHub optional Phase 2]
  end

  subgraph d1 [D1 game_platform]
    Users[(users / profiles / settings)]
    SocialDB[(friendships / blocks / invitations / activity / notifications)]
    GameDB[(games / favorites / recent)]
    Comp[(matches / stats / leaderboards / tournaments)]
    EconDB[(wallet_transactions)]
    Analytics[(analytics_events)]
  end

  clients --> API
  clients -->|WS ticket| GR
  clients -->|WS session| PS
  API --> Auth
  API --> Social
  API --> Econ
  API --> Catalog
  API --> d1
  GR --> d1
  PS --> d1
  Social --> PS
```

---

## 3. Phân lớp trách nhiệm

### 3.1 Web (`apps/web`)

| Module | Trách nhiệm |
|---|---|
| `app/(platform)/` layout mới | Sidebar desktop, bottom nav mobile, right rail |
| `components/social/*` | Friend list compact, presence dot, invite modal |
| `components/feed/*` | Home sections, skeletons, empty states |
| `lib/api.ts` | Mở rộng endpoints; giữ CSRF + credentials |
| `lib/useRealtime.ts` (mới) | WS user channel hoặc SSE fallback + reconnect |
| `games/*` | **Không đổi authority**; optional `onMatchEnd` analytics hook |

### 3.2 API Worker

| Domain module (đề xuất đường dẫn) | Trách nhiệm |
|---|---|
| `lib/auth.ts`, `session.ts` | Giữ |
| `lib/db.ts` | Tách dần → `lib/db/*.ts` repositories |
| `lib/social/friends.ts` | Mở rộng block, search |
| `lib/social/invitations.ts` | Tạo/accept/expire |
| `lib/social/activity.ts` | Ghi event sau match/mission (async `waitUntil`) |
| `lib/presence/` | Snapshot D1 + push qua PresenceHub |
| `lib/notifications/` | CRUD + fanout |
| `lib/catalog/` | Metadata, favorites, recent |
| `lib/matchmaking/` | Queue trong DO hoặc D1 lease rows |
| `lib/competition/` | Leaderboard strategies, challenges (sau) |
| `lib/analytics/` | Ingest batch events |
| `api/*.ts` | Route mỏng, zod schemas |

### 3.3 Durable Objects

| DO | Khi nào |
|---|---|
| **GameRoom** | Giữ — gameplay, chat phòng, match commit |
| **PresenceHub** (1 instance sharded by `userId hash` hoặc single với limit) | Milestone 1–2: heartbeat, fanout friend presence |
| **Matchmaker** (optional) | Milestone 2: queue per `gameCode`, alarm cleanup |

**Lựa chọn PresenceHub (khuyến nghị MVP):**

- Một DO namespace `presence` với id = `slice(userId,0,8)` hoặc region `global` + in-memory map + D1 snapshot mỗi 60s cho recovery approx  
- Client: `wss://game.../ws/presence?` sau login (cookie session, không ticket)  
- Heartbeat 30s; OFFLINE sau 90s không heartbeat; IN_GAME set từ GameRoom via Worker internal POST khi join ticket issued / leave

**Alternative nhỏ hơn (Milestone 1):** chỉ D1 `user_presence_snapshots` + polling 30s on Home — realtime Phase 2.

### 3.4 D1 schema nhóm (additive)

Chỉ tạo bảng **chưa có** tương đương:

| Nhóm | Bảng | Ghi chú |
|---|---|---|
| Identity | `user_settings` | privacy, notification prefs JSON |
| Social | `user_blocks` | blocker/blocked |
| Social | giữ `friendships` | thêm status `BLOCKED` hoặc tách block table |
| Invitations | `invitations` | type ROOM/GAME/CHALLENGE, status, expires_at, payload_json |
| Activity | `activity_events` | actor, type, visibility, metadata_json |
| Activity | `activity_reactions` | optional P2 |
| Games | `game_catalog_meta` hoặc ALTER `games` | category, thumb_key, tags |
| Games | `game_favorites`, `recent_games` | user_id + game_code |
| Comp | `leaderboard_snapshots` | optional cache weekly |
| Comp | `challenges`, `tournaments*` | Milestone 4 |
| Notifications | `notifications`, `notification_preferences` | |
| Analytics | `analytics_events` | partitioned by day index |

**Không duplicate:**

- `wallet_transactions` — ledger missions  
- `friendships` — đủ cho friend graph MVP  
- `game_rooms` / `room_players` — room platform  

**missions/achievements:** giữ derive từ matches + wallet keys; thêm `mission_progress` chỉ nếu perf yêu cầu.

---

## 4. API & WebSocket đích (rút gọn)

### REST (bổ sung, không phá route cũ)

| Nhóm | Endpoints |
|---|---|
| Me aggregate | `GET /me` → profile, wallet summary, unread notifications, streak |
| Feed | `GET /feed/home` → sections server-composed (hoặc client compose 3–4 calls đầu) |
| Friends | `GET /users/search?q=`, `POST /me/blocks/:id` |
| Presence | `GET /friends/presence`, `POST /me/presence` (heartbeat HTTP fallback) |
| Invitations | `GET/POST /me/invitations`, `POST /invitations/:id/accept` |
| Activity | `GET /feed/activity?cursor=` |
| Catalog | `GET /games?tab=popular`, `POST /me/favorites/:code` |
| Notifications | `GET /me/notifications`, `PATCH .../read` |
| Matchmaking | `POST /matchmaking/enqueue`, `DELETE .../cancel` |
| Challenges / Tournaments | Phase 4 |

### WebSocket channels

| Channel | Events |
|---|---|
| Room (existing) | `room.updated`, `game.*`, `chat.message` |
| User/Presence | `presence.updated`, `notification.created`, `friend.accepted`, `invitation.created` |

Envelope thống nhất:

```json
{
  "v": 1,
  "eventId": "evt_...",
  "type": "notification.created",
  "ts": 1733894400000,
  "actorId": "u_...",
  "targetId": "u_...",
  "payload": {}
}
```

---

## 5. Home feed composition

**Phase A (client compose, nhanh):** Parallel fetch:

- `GET /users/me` (mở rộng) hoặc profile + wallet  
- `GET /me/rewards`  
- `GET /matches/history?limit=3`  
- `GET /rooms?limit=10`  
- `GET /me/friends` + presence poll  

**Phase B:** `GET /feed/home` — server cache 10–30s per user (edge không bắt buộc).

Sections map 1:1 master prompt A–G.

---

## 6. Game integration contract (unchanged core)

Giữ `GameEngine` + `GameViewProps`. Bổ sung **optional hooks** trong shared (không bắt buộc mọi game):

```ts
// packages/shared/src/platform-hooks.ts (future)
export interface PlatformHooks {
  /** Leaderboard score contribution after validated outcome */
  leaderboardContribution?(outcome: GameOutcome): { metric: string; value: number }[];
  /** Whether solo practice without room is allowed */
  supportsSolo?: boolean;
}
```

Engine đăng ký hooks trong `meta` — default undefined.

---

## 7. Leaderboard strategy registry

`apps/server/src/lib/competition/strategies.ts`:

| game_code | Strategy |
|---|---|
| `chess` | ELO update từ pairwise outcome (implement khi commitResult) |
| `uno`, `tienlen`, `flightchess` | wins + win_rate tie-break |
| `blackjack` | mode-dependent stats only |
| default | wins DESC |

Friends leaderboard: filter `user_id IN (...)` friends ACCEPTED.

---

## 8. Security architecture

- Mọi `/me/*` và invitation accept: `requireUser` + block check  
- Invitation accept: revalidate room capacity + status server-side  
- Activity visibility: `PUBLIC` / `FRIENDS` / `PRIVATE` — default FRIENDS for match win  
- Rate limits: invitations 20/day, friend requests existing 50 pending  
- Presence: không leak IN_ROOM roomId nếu `user_settings.showRoom=false`  
- Analytics: no PII in payload; user id hashed optional  

---

## 9. Tương thích tài liệu cũ

| Doc | Hành động |
|---|---|
| `API_SPEC.md` | Cập nhật khi implement invite; đánh dấu WS events thực tế |
| `DATABASE.md` | Sync friendships layout với `0011` |
| `PLATFORM_SPEC.md` | Append social phases |
| `PRD.md` | Optional addendum social platform |

---

## 10. Deviation có chủ đích (so master prompt)

| Master | Quyết định |
|---|---|
| Tailwind + nhiều package | Giữ CSS hiện tại đến khi UI shell ổn |
| R2 thumbnails | D1/static `/games/{code}.webp` hoặc public assets trước |
| `apps/admin` riêng | Giữ `/admin` trong web |
| Facebook SDK | Không dùng |

---

## 11. Module reuse vs refactor vs new

| Tái sử dụng nguyên xi | Refactor nhẹ | Xây mới |
|---|---|---|
| `GameRoom`, `commitResult`, engines | `db.ts` split; `Header` → platform layout | `PresenceHub`, invitations, notifications |
| Auth, wallet, rewards, friends core | Home page → feed sections | Activity feed, challenges, tournaments |
| `api/router` pipeline | Leaderboard query → strategy | Analytics pipeline, matchmaking DO |
| Admin moderation | Games row → richer metadata migration | `/feed/home`, game detail route |

Kiến trúc này đạt master prompt **bằng incremental delivery** mà không fork repository.