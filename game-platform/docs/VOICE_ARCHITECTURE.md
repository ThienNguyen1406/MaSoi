# Voice Room: audit and architecture

Status: **DRAFT for approval (Task 0, read-only audit). No code has been written.**
Date: 2026-12-07. Companion: [VOICE_IMPLEMENTATION_PLAN.md](VOICE_IMPLEMENTATION_PLAN.md).

Goal: add always-on audio rooms to Game Hub rooms using WebRTC + Cloudflare Realtime SFU. The Werewolf engine, game rules and the 20-player limit do not change. Voice is a separate layer coordinated by the existing `GameRoom` Durable Object.

"Verified" below means read from the repo or from Cloudflare's official docs/OpenAPI in this audit. "Proposed" means my design call and needs approval.

---

## 1. Repository audit

### 1.1 Authentication and CSRF
- Session is an opaque token in an HttpOnly cookie `gp_session`. `loadSession()` (`apps/server/src/lib/auth.ts:14`) hashes it and looks it up in D1; role and bans always come from D1.
- `handleApi()` (`apps/server/src/api/router.ts:41`): every state-changing method (`POST/PATCH/PUT/DELETE`) must send header `x-gp-csrf: 1`, else 403 `CSRF` (`router.ts:62`). CORS preflight allows only `content-type, x-gp-csrf, x-request-id` (`router.ts:49`).
- Body: JSON only, hard cap **16 KiB** (`MAX_BODY_BYTES`, `api/core.ts:7`), validated with zod through `route(..., { body })`.
- Rate limit: every authenticated write does a D1 upsert on `rate_limits`, 60 writes/min/user (`router.ts:15,76`). **This matters for heartbeats, see §2 C6.**
- Route handlers are thin. Room routes call the DO through `callRoom()` (`api/rooms.ts:19`) at `https://room/<path>`; the DO is reachable from the Worker only (`index.ts:26` forwards just `/ws/rooms/:id`).

### 1.2 Room join and reconnect
1. `POST /rooms/:id/join-ticket` signs an HMAC ticket (60 s TTL, room-bound, `role: player|spectator`) (`rooms.ts:117`, `lib/ticket.ts`).
2. Browser opens `/ws/rooms/:id?ticket=`; `GameRoom.upgrade()` (`GameRoom.ts:171`) checks Origin, verifies the ticket, enforces single use by storing the `jti`, calls `decideJoin()` (`room/logic.ts:16`), replaces any older socket of the same user (close code 4000), then sends `room.snapshot`, game projections and chat.
3. `decideJoin`: seated user keeps their seat (reconnect); a player ticket gets a free seat only while `WAITING`; everyone else, and anyone who left mid-match, is a **spectator**.
4. Client reconnect (`web/src/lib/room-socket.ts:116`): exponential backoff, new ticket each time; close codes 4000-4099 mean "do not return".
5. **Spectators are not stored.** They exist only as an open WebSocket with `Attachment{userId,name,role}`; `RoomView.spectatorCount` is computed from open sockets (`GameRoom.ts:541`). A closed socket does not mean the user left a *seat*: seats survive socket loss; only `room.leave` / `POST /leave` frees or forfeits one (`GameRoom.ts:359`).

### 1.3 Durable Object storage and alarm
- One `GameRoom` per room (`idFromName(roomId)`), SQLite-backed (`wrangler.jsonc:20`, tag `v1`). State key `room` (whole `RoomData`), plus `jti`, `req:<userId>` idempotency rings, `chat:<channel>`.
- Constructor reloads `room` inside `blockConcurrencyWhile`; `this.room` is only a cache. Rate windows are in memory and reset on hibernation (documented shortcut).
- `persist()` (`GameRoom.ts:423`) is the single choke point: it writes `room` + extra keys in **one** `storage.put`, bumps `stateVersion`, then broadcasts and syncs D1 in `waitUntil`.
- **There is exactly one alarm per DO.** `armAlarm()` (`GameRoom.ts:472`) takes the minimum of: engine deadline, pending D1 commit retry, idle expiry. It calls `deleteAlarm()` when none apply. Voice timers (heartbeat expiry, cleanup retry) must be merged into this function or they would be deleted by it.
- Idle expiry only fires when `openSockets().length === 0`.

### 1.4 WebSocket protocol and size limit
- Protocol v1, `packages/shared/src/protocol.ts`. `ServerMessage` is a closed union; `GameRoom.send()` is typed `Out` and wraps every message in `Envelope{v,roomId,stateVersion,serverTime}`.
- The 4 KiB limit (`MAX_CLIENT_MESSAGE_BYTES = 4096`, `protocol.ts:6`) is enforced **only on client→server messages** (`room/messages.ts:27`). Server→client messages have no code-level cap.
- Client rate limit: 20 msgs/5 s then `RATE_LIMITED`, 40 then close 1008 (`logic.ts:57`).
- Client `applyMessage()` drops any message whose `stateVersion` is older than the last seen (`room-socket.ts:42`). Voice events must not bump `stateVersion` (a bump triggers a D1 `syncRoom`), so they need their own `voiceRevision`.

### 1.5 Game status transitions
`RoomStatus`: `WAITING → PLAYING → FINISHED → (rematch) WAITING|PLAYING`; `CANCELLED` and `EXPIRED` are terminal (`protocol.ts:9`). Transitions happen only inside `GameRoom.handle()`, `leave()`, `close()` and `alarm()`, and all end in `persist()`. Werewolf phases (`NIGHT/DAY/VOTING/GAME_OVER`) live inside the engine state and advance via `applyAction` / `onTimeout` / `onPlayerLeave`, again followed by `persist({game:true})`.

### 1.6 Authoritative alive/dead
Verified in `packages/shared/src/games/werewolf/index.ts`:
- Source of truth: `State.alive: Record<userId, boolean>` (line 42). Set false only by `kill()`; **nothing in the engine ever sets it back to true** (no resurrection rule).
- Death paths: night resolution, vote elimination, and `onPlayerLeave` (leaving = death).
- Projection: `PublicState.players[].alive` (line 65). It is a projection of the same map.
- `GameRoom` holds the engine state as `game: unknown` and has **no knowledge of `alive`**. `GameEngine` (`engine.ts:39`) has no alive/dead hook; the closest are `chatChannels()` (werewolf returns `['dead']` for dead players) and `getPublicState()`.
- Non-seated users (spectators, players who left) have no entry in `roles/alive` at all.

Consequence: voice needs a small additive hook on the engine interface (see C3).

### 1.7 Deployment and migration conventions
- One Worker `game-platform` (`wrangler.jsonc`): API + `GameRoom` DO + static assets from `apps/web/out`; D1 binding `DB` (`game_platform`); custom domain `game.langbeo.click`. Secrets via `wrangler secret put` / `.dev.vars` (`TICKET_SECRET`, `SESSION_SECRET`). Optional bindings are declared optional in `env.ts` (e.g. `AVATARS?`).
- D1 migrations: `apps/server/migrations/NNNN_name.sql`, currently `0001`…`0009`. Applied with `npm run db:migrate:local|remote`. Epoch-ms integers, 0/1 booleans, indexes for real queries.
- No new DO class is needed for voice, so no new `migrations` tag in `wrangler.jsonc`.
- `docs/IMPLEMENTATION.md` lists `engine.ts`, `protocol.ts`, `index.ts`, `env.ts`, `wrangler.jsonc` as **integration-owner files: do not edit without approval**.
- Tests: vitest in plain Node (`vitest.config.ts`). `GameRoom.ts` imports `cloudflare:workers`, so the DO class itself is **not** unit-testable; existing tests cover only pure modules (`logic.test.ts`). Voice logic must be pure with injected ports.

---

## 2. Conflicts between the request and the repo

| # | Request says | Repository reality | Proposed resolution | Needs your decision |
|---|---|---|---|---|
| C1 | Add voice | `docs/PRD.md` §10 lists "Voice/video calls" as **out of scope for MVP**; `CLAUDE.md` says architecture changes need an approved ADR and conflicts must be reported | Treat your request as the approval; record it as ADR-005 (§12). I will not edit PRD.md unless you ask | **Yes, confirm** |
| C2 | Migration `0002_voice_rooms.sql` | `0002`…`0009` exist | Use `0010_voice_rooms.sql` | No |
| C3 | Permissions from "authoritative alive/dead" | `GameRoom` cannot see `alive`; `GameEngine` has no hook | Add optional `voice?: { isAlive(state, playerId): boolean }` to `GameEngine`; Werewolf implements it from `state.alive`. Additive, no rule change | **Yes: edits integration-owner file `engine.ts`** |
| C4 | Extend the WS protocol additively | `protocol.ts` is integration-owner; `ServerMessage` is a closed union | Add the `voice.*` union members only | **Yes: edits `protocol.ts`**, also `env.ts`, `wrangler.jsonc` (new vars), `index.ts` untouched |
| C5 | Werewolf voice | Werewolf is **disabled** in Game Hub (`migrations/0006_hide_werewolf.sql`, `games.enabled = 0`), so voice cannot be reached until re-enabled. The older `/ma-soi/` app at the repo root is a different product and is not touched | Build and test voice with the engine enabled locally; re-enabling Werewolf in production is a separate decision | **Yes: which games get voice, and when to re-enable** |
| C6 | Heartbeat every 15 s via REST | Every REST write costs one D1 upsert (`router.ts:76`) and shares the 60/min budget. 50 users × 4/min = 200 D1 writes/min per busy room, for nothing | Heartbeat route skips the D1 limiter (new route flag in `core.ts`/`router.ts`); abuse limit applied inside the DO in memory | No (design call) |
| C7 | "up to 49 remote audio tracks per listener" | Only living **players** publish and the game cap is **20**, so a listener receives **at most 20** (19 excluding self) audio tracks. The other 30 participants are spectators/dead and never publish | Size the subscriber for ≤20 tracks; still load-test 50 participants as *listeners* | No |
| C8 | `voice.snapshot` over WS, ≤4 KiB | 50 participants × (id + name + flags) can exceed 4 KiB | WS `voice.snapshot` carries only `{revision, count, you}`; the full list is `GET /voice` (what Cloudflare's own video-room example does: WS says "changed", HTTP fetches the snapshot) | **Yes, confirm deviation** |
| C9 | SDP via REST | Subscriber answer for 20 audio m-sections is plausibly 12–16 KiB; the cap is 16 KiB | Per-route larger body cap (e.g. 64 KiB) for the two SDP routes only. Measure real size in Task 3 | No (verify) |
| C10 | Voice rules | Spec says mics are always open and no game-rule change. At night every living player can speak and everyone hears, so wolves cannot coordinate secretly by voice while the game still offers a private `wolves` text channel | Out of scope by your decision; documented as a known limitation (§10). Phase-gated voice would be a separate feature | **Yes, acknowledge** |
| C11 | Voice outside a match | Spec defines alive/dead/spectator only | Proposed: when `status ≠ PLAYING` (lobby, after game over) every seated player may publish. Werewolf's own text chat already reopens `all` at `GAME_OVER` | **Yes, confirm** |
| C12 | "Kicked participant" | `GameRoom` has no kick feature | Row in the permission table is implemented as a pure function input but there is no endpoint to produce it. Moderation endpoints stay optional and deferred | No |

---

## 3. Cloudflare Realtime SFU facts (verified from official docs, 2026-12-07)

Source: `developers.cloudflare.com/realtime/sfu/**` and the OpenAPI `realtime-api-2024-05-21.yaml`.

- Base URL `https://rtc.live.cloudflare.com/v1`; header `Authorization: Bearer <APP_SECRET>`; paths relative to `/apps/{appId}`.
- Operations used: `POST /sessions/new` (no body, **201**, `{sessionId}`); `POST /sessions/{id}/tracks/new`; `PUT /sessions/{id}/renegotiate`; `PUT /sessions/{id}/tracks/close`; `GET /sessions/{id}` (tracks listed by `mid`, `status`). There is also `PUT /tracks/update` (simulcast; unused).
- **Publish:** body `{ sessionDescription:{type:"offer",sdp}, tracks:[{location:"local", mid, trackName}] }`. Response has the SFU **answer**; no `/renegotiate` needed for it.
- **Subscribe:** body `{ tracks:[{location:"remote", sessionId:<publisher>, trackName}] }`, no local offer. Response `requiresImmediateRenegotiation:true` + an SFU **offer**; the browser answers and the backend calls `PUT /renegotiate` with `{sessionDescription:{type:"answer",sdp}}`. Returned `tracks[]` map each remote publication to the **receiving `mid`**.
- **Close:** `tracks:[{mid}]`, `force:true` closes without SDP on a live session (per-item results; `close_track_error` = already closed). `force:false` needs an endpoint offer and returns an answer.
- A `200` can contain failed items. Every `tracks[]` item must be checked for `errorCode`/`errorDescription`. Request-level errors also use `errorCode`.
- Mutations on one session must be serialized, including the SDP exchange. Overlap can give HTTP `406`. Different sessions are independent. After a lost response, "replace the connection" is the documented recovery for `renegotiate`/`tracks/new`; repeating them is unsafe.
- Limits: 50 API requests/s **per session**; ≤64 tracks per `tracks/new`; no fixed track-per-session cap; a track with **no incoming packets for 30 s is garbage-collected**; a session that loses WebRTC connectivity can be reused for 30 s; operations needing transport wait up to 5 s for connectivity; an unconnected new session can expire before first use.
- Pricing: $0.05/GB egress (SFU+TURN share), first 1,000 GB/month free; ingress free.
- Cloudflare's public STUN is `stun.cloudflare.com:3478`. Codecs: Opus supported.
- **Not verified / not found in docs:** an API to delete a session (docs say discard the session by closing the PeerConnection and the SFU reclaims it); behavior of muted/DTX audio against the 30 s inactivity rule; real SDP sizes; real latency. These become tests, not assumptions.

---

## 4. Target architecture

```
Browser ──REST (cookie + x-gp-csrf)──► Worker router ──fetch──► GameRoom DO ──HTTPS (App Secret)──► Cloudflare SFU
   │                                    (auth, zod, D1 rate)      │  VoiceService (ports)
   │◄─ WebSocket (existing, metadata only: voice.* events) ───────┘  state in DO storage
   └──────────── WebRTC audio (2 PeerConnections: publisher, subscriber) ───────────────► SFU
```

- **GameRoom** stays the source of truth for membership, identity, match state, alive/dead, host, lifecycle. It calls into voice at fixed points (§5.3).
- **VoiceService** (new, `apps/server/src/room/voice/`) is pure TypeScript with injected ports `{ storage, sfu, clock, emit, snapshotOf(room) }`. It imports nothing from `cloudflare:workers`, so it is unit-testable in Node.
- **realtime-sfu.ts** (`apps/server/src/lib/`) is the only code that knows Cloudflare's HTTP shapes. Secrets (`REALTIME_SFU_APP_ID`, `REALTIME_SFU_APP_SECRET`) exist only as Worker secrets; unset = voice disabled (`GET /voice` → `{enabled:false}`), mirroring the optional `AVATARS` binding.
- No second Durable Object. No D1 on the realtime path. D1 only for audit metadata (§6).

Identifiers: browsers only ever see an opaque **connectionId** (server-issued random) and application `userId`s. Cloudflare `sessionId`s, `trackName`s and `mid`s of other people never reach the client except the receiving `mid`s of its own subscriber session, which are meaningless elsewhere.

---

## 5. Server design

### 5.1 State (proposed; one namespace in DO storage)
Per-participant keys avoid rewriting ~30 KB on every heartbeat:
- `voice:meta` → `{ revision, epochCounter, lastCleanupAt }`
- `voice:p:<userId>` → `VoiceParticipant`
- `voice:cleanup` → queue of provider resources still to close `{sessionId, mid?, attempts, nextAt}`

```ts
interface VoiceParticipant {
  userId: string; displayName: string;
  participantType: 'PLAYER' | 'SPECTATOR';
  lifeStatus: 'ALIVE' | 'DEAD' | 'SPECTATOR';
  canPublish: boolean; canSubscribe: boolean;
  selfMuted: boolean;                 // informational, set by the client; never grants anything
  connected: boolean;                 // heartbeat-based, not socket-based
  connectionId: string; connectionEpoch: number;
  publisher: { sessionId: string; mid: string; trackName: 'microphone';
               state: 'NEGOTIATING' | 'PUBLISHED' | 'CLOSING' } | null;
  subscriber: { sessionId: string; mids: Record<string /*publisher userId*/, string /*receiving mid*/>;
                negotiation: { state: 'IDLE' | 'AWAITING_ANSWER'; since: number; token: string } } | null;
  joinedAt: number; lastHeartbeatAt: number;
}
```
`publisher.mid` is stored because closing a dead player's microphone needs `tracks/close` with the **publisher-side mid** (`force:true`).

Heartbeats update memory and are persisted at most every ~20 s per participant. After hibernation `lastHeartbeatAt` restarts from wake time (grace), so cleanup may be delayed by up to one timeout, never premature.

### 5.2 Permissions (pure function, server-only)
```
lifeStatus(room, userId):
  not an active seat                         → SPECTATOR
  room.status ≠ PLAYING                      → ALIVE            (C11, proposed)
  engine.voice.isAlive(room.game, userId)    → ALIVE | DEAD
  engine has no voice hook                   → voice disabled for the room (C5)
canPublish   = lifeStatus == ALIVE
canSubscribe = participant present and not kicked
```
Inputs come only from `RoomData` and the engine state. Nothing from the client (`isDead`, `canPublish`, role, SFU ids) is read.

**Death flow** (satisfies the 7 steps in the request):
1. `persist()` writes the new game state (existing behavior).
2. In the *same* `storage.put`, voice `reconcile(room)` (pure, no I/O) has computed new `lifeStatus/canPublish` per participant and queued `voice:cleanup` entries. One atomic write, so a crash cannot persist a death without the revocation intent.
3. After the write: `waitUntil` runs the SFU `tracks/close` (`force:true`, publisher session, stored `mid`). Failure leaves the cleanup entry; the alarm retries.
4. Publication removed from discovery immediately (same write), `voice.publication.removed` + `voice.permission.updated` broadcast, `voiceRevision++`.
5. Dead player's subscriber session is untouched.
6. TOCTOU: `publish` re-reads permission **after** the SFU call returns; if it was revoked meanwhile, the new track is force-closed before replying.

**Resurrection:** `reconcile` simply yields `canPublish=true` again. The old publisher session is never reused: the next `publish` creates a new session. (The Werewolf engine cannot revive; this path is covered by unit tests with a fake engine and works for future engines.)

### 5.3 Integration points in `GameRoom` (the only edits to existing room code)
| Where | Call |
|---|---|
| `persist()` before `storage.put` | `voice.reconcile(room)` → extra keys merged into the same put |
| `persist()` after broadcast | `voice.flush()` via `waitUntil` (SFU closes, events) |
| `leave()` and room close/expire | `voice.remove(userId)` / `voice.closeAll()` |
| `armAlarm()` | include `voice.nextAlarmAt()` in the `Math.min` |
| `alarm()` | `voice.onAlarm(now)`: heartbeat expiry, cleanup retries |
| `fetch()` | new internal routes `POST/GET /voice/*` forwarded to `VoiceService` |
| `upgrade()` | send `voice.snapshot` after the existing messages |

### 5.4 Negotiation without in-memory locks
Cloudflare requires a mutation to stay open until the SDP exchange completes, but here that spans **two browser round-trips** (`subscribe` returns an SFU offer; `subscribe/answer` returns the answer). The DO can be evicted in between, so an in-memory mutex is not enough.

Proposed: a **persisted lease** per SFU session: `negotiation{state, since, token}`.
- `subscribe`/`sync`: if `AWAITING_ANSWER` and `now - since < 10 s` → 409 `VOICE_BUSY` (client retries); if older → the exchange is considered lost, the subscriber session is **replaced** (Cloudflare's documented recovery), lease reset.
- `subscribe/answer` must carry the `token` it was given; a mismatch or `IDLE` state is rejected, so an old answer can never be replayed.
- Within one request, calls to the SFU for the same session are chained through an in-memory promise queue (needed because DO `await fetch` lets other requests interleave).
- Publisher session has the same lease (`NEGOTIATING`).

### 5.5 Endpoints → SFU calls
| Endpoint | Does |
|---|---|
| `GET /voice` | enabled flag, my permissions, participant list, publications, `revision` |
| `POST /voice/join` | verify membership (§5.6); create/refresh participant; `epoch++`; new `connectionId` |
| `POST /voice/publish` | check `canPublish`; `sessions/new`; `tracks/new` local; return SFU answer; publication becomes discoverable when the browser reports `connected` (reported inside the heartbeat body, so no extra endpoint) |
| `POST /voice/subscribe` | requested `userId`s ∩ discoverable, excluding self; `sessions/new` if needed; `tracks/new` remote (one batch, ≤64); return offer + `token` + `{userId, mid}` map |
| `POST /voice/subscribe/answer` | `PUT renegotiate` with the browser's answer; clear lease |
| `POST /voice/subscribe/sync` | reconcile desired vs current: `tracks/new` for added, `tracks/close force:true` for removed mids |
| `POST /voice/heartbeat` | refresh `lastHeartbeatAt`, record connection states and `selfMuted` |
| `POST /voice/leave` | remove participant, queue closes |

Every mutating call carries `{connectionId, epoch}`; a mismatch is 409 `VOICE_STALE_EPOCH`. Every Cloudflare response is checked at HTTP level and per item, then mapped to stable app codes (e.g. `VOICE_SFU_UNAVAILABLE`, `VOICE_TRACK_NOT_FOUND`, `VOICE_NEGOTIATION_FAILED`). Retries only for idempotent calls (`GET`, forced `tracks/close`) and `retryable_transient_error`; **never** for `tracks/new` or `renegotiate`.

### 5.6 Who may join voice
- Seated active player: yes.
- Spectator: must have an **open room WebSocket** at `join` time (the only place spectators exist). After joining, the participant record is the membership proof, so a flapping socket does not evict them.
- Cap: 50 participants in total (`VOICE_FULL`, 409). The 51st is rejected before any SFU call.
- Banned/closed room: rejected using the same checks as `join-ticket`.

### 5.7 Heartbeat, reconnect, cleanup
- Client heartbeat every 15 s; server timeout 45 s (`VOICE_HEARTBEAT_TIMEOUT_MS`, optional var). On expiry the participant is marked `connected:false` and their publication is withdrawn and closed; the record is deleted after a further grace period.
- Reconnect = `join` again: same identity, new `connectionId` and `epoch`, new SFU sessions; the old sessions are queued for cleanup. Responses carrying an old epoch are ignored by both server and client.
- Room close/expire/cancel: `closeAll()` force-closes all ≤20 publisher mids; subscriber sessions have no media to close and are released when browsers close their PeerConnections on `room.closed`.
- Failed closes stay in `voice:cleanup` and are retried from the alarm with backoff and an attempt cap.
- Tab refresh/crash: heartbeat expiry covers it. A closed WebSocket alone never removes anyone.

### 5.7a Audit table (D1, `0010_voice_rooms.sql`)
Low-volume metadata only (join/leave/close events: who, room, when, reason, provider session ids). No SDP, no audio, no secrets, no per-heartbeat or mic-toggle rows.

---

## 6. WebSocket events (additive)
`voice.snapshot{revision,count,you:{canPublish,canSubscribe}}`, `voice.participant.joined|left|updated`, `voice.publication.added|removed{userId}`, `voice.permission.updated{userId,canPublish,lifeStatus}`, `voice.error{code}`, `voice.revision{revision}`.
All carry `revision`; clients ignore `revision ≤ lastSeen` and refetch `GET /voice` on any gap. No SDP, no provider ids. Existing event payloads do not change. Voice events reuse the current `stateVersion` and do not bump it.

---

## 7. Browser design
- Two `RTCPeerConnection`s: publisher (sendonly mic) and subscriber (recvonly). ICE servers: `stun:stun.cloudflare.com:3478`. After `setLocalDescription`, wait for ICE gathering with a bounded timeout (≈3 s) and send `pc.localDescription`.
- Mic permission denied or no device: stay joined as listener-only; show the error; never block listening.
- Mute: **`track.enabled = false`, never `replaceTrack(null)` or stopping the sender.** Cloudflare garbage-collects a track with no packets for 30 s, so a fully silent sender would lose its publication. Whether browsers keep emitting enough packets for a disabled track is **unverified and is a Task 5 test**; fallback is to re-publish on unmute.
- Playback: one `<audio>` element per remote track keyed by `mid → userId`, with cleanup on removal; if `play()` is blocked by autoplay policy, show a "Bật âm thanh" button.
- Speaker mute is local only (`audio.muted`), allowed for everyone.
- Old callbacks check `attemptId/epoch` before touching state.
- Speaking indicator from `getStats().audioLevel` (or an `AnalyserNode`) on received tracks, sampled at ≤5 Hz.
- Secure context: `getUserMedia` works on `https://` and `localhost` only. Local two-browser tests must use `localhost` and `127.0.0.1` (same cookie-host rule as the rest of the Hub).

---

## 8. Capacity and cost (back-of-envelope, **not measured**)
- Publishers ≤ 20 (game cap), listeners ≤ 50. Streams delivered = listeners × publishers − self.
- Assumption to be measured: voice Opus ≈ 32 kbps per active stream.
  - Worst case, 20 publishers all speaking, 50 listeners: 980 streams ≈ 31 Mbps ≈ 14 GB/hour.
  - Typical, 3 simultaneous speakers: 147 streams ≈ 4.7 Mbps ≈ 2.1 GB/hour.
- Egress price $0.05/GB after 1,000 GB/month free (shared with TURN). Silent-but-published tracks may still cost some egress; to be measured.
- Browser load: ≤20 decoders on a phone is plausible but unproven. **No claim of 50-person capacity until the load tests in the plan are run.**

---

## 9. Security checklist
- App Secret only in Worker secrets; never logged, never in responses, URLs or bundles. Logs carry roomId/userId/errorCode only, never SDP.
- Permissions computed on the server; client flags ignored. Client cannot choose Cloudflare ids.
- Cross-room isolation: participant state lives in that room's DO; a `connectionId` is useless elsewhere.
- Subscription authorization: server intersects requested users with the discoverable set.
- CSRF header + cookie auth + zod on every endpoint; body caps; D1 rate limit on writes except heartbeat (DO-side abuse limit).
- Separate Cloudflare SFU apps for dev and prod.
- SDP is attacker-controlled text: only forwarded to Cloudflare, never parsed into app state; size-capped.

## 10. Known limitations (documented, not bugs)
1. Always-on voice does not respect Werewolf night rules (C10).
2. Werewolf is disabled in the Hub until re-enabled (C5).
3. No session-delete API found; release relies on closing PeerConnections.
4. DO tests cannot run in plain vitest; the DO wiring is verified by a `wrangler dev` smoke test.
5. Real audio tests need a development SFU app secret and two real browsers with microphones, which this environment cannot supply by itself.

## 11. Open risks to test early
mute vs 30 s inactivity; subscriber SDP size vs body cap; time to first audio with ~20 tracks; Safari/iOS autoplay and mic behavior; DO subrequest limits on cleanup bursts (depends on plan tier); phone CPU with 20 decoders.

## 12. ADR-005 (proposed): Voice rooms via Cloudflare Realtime SFU
- Context: the PRD lists voice as out of MVP; the group wants to stop using an external app during play.
- Decision: add audio-only voice coordinated by the existing `GameRoom` DO, media through Cloudflare Realtime SFU; no new DO class, VPS or dependency.
- Consequences: new secrets and a Cloudflare Realtime app; egress cost after the free 1,000 GB; additive changes to `engine.ts`, `protocol.ts`, `env.ts`, `wrangler.jsonc`; PRD §10 needs a one-line update once accepted.
- Status: **proposed, awaiting approval.**
