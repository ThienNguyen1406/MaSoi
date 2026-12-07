# Voice Room: implementation plan

Status: **DRAFT, waiting for approval. Task 0 (audit) is done; nothing below has been implemented.**
Read [VOICE_ARCHITECTURE.md](VOICE_ARCHITECTURE.md) first: it holds the audit, the conflicts (C1–C12) and the design. This file turns it into ordered, checkable work.

## 0. Gate: decisions needed before Task 1

| ID | Decision | My recommendation | Blocks |
|---|---|---|---|
| D1 | Accept ADR-005 and the PRD §10 exception (C1) | Yes | everything |
| D2 | Allow edits to integration-owner files: `engine.ts` (optional `voice` hook), `protocol.ts` (`voice.*` messages), `env.ts` + `wrangler.jsonc` (optional SFU bindings, timeout var) (C3, C4) | Yes, additive only | Task 2 |
| D3 | Which games get voice. Default: only engines that declare the `voice` hook (Werewolf) (C5) | Werewolf only | Task 2 |
| D4 | Outside a running match (lobby, after game over) everyone seated may speak (C11) | Yes | Task 2 |
| D5 | `voice.snapshot` carries only `{revision,count,you}`; list via `GET /voice` (C8) | Yes | Task 3 |
| D6 | Acknowledge night-phase limitation of always-on voice (C10) | Acknowledge | none |
| D7 | Cloudflare setup: create a **dev** SFU app and provide `REALTIME_SFU_APP_ID/SECRET` in `.dev.vars` (never in chat or git) | Required for any real audio test | Tasks 2 (smoke), 5 |
| D8 | Re-enable Werewolf in the Hub (`games.enabled=1`) when? (C5) | After staging passes | release only |

No new npm dependency is planned. `zod` and `vitest` are already installed.

## 1. Working rules (from `CLAUDE.md` and the request)
- Sequential tasks, one owner at a time, no parallel edits of shared files.
- Each task: list files → explain → implement only that task → run its tests → report exact commands and results → stop if critical tests fail.
- Never mark a test passed unless it was run. Anything needing real browsers, a real SFU secret, or a staging deploy is reported as **not run** until it is.
- Existing games, chat and board behavior must keep passing `npm test`, `npm run typecheck`, `npm run build`.

## 2. Task 1: SFU adapter

Files (new):
- `apps/server/src/lib/realtime-sfu.ts`: `createSfuClient({appId, secret, fetch, timeoutMs})` with `createSession()`, `newTracks()`, `renegotiate()`, `closeTracks()`, `getSession()`.
- `apps/server/src/lib/realtime-sfu.types.ts`: request/response types copied from the OpenAPI (only the fields actually used).
- `apps/server/src/lib/negotiation-queue.ts`: per-session promise chain (`run(sessionId, fn)`), with cancel on discard.
- Tests: `realtime-sfu.test.ts`, `negotiation-queue.test.ts` (fake `fetch`, fake timers).

Behavior:
- Bearer auth, JSON, `AbortController` timeout (default 8 s).
- Check HTTP status **and** every per-item `errorCode`; map to stable app errors: `SFU_UNAUTHORIZED`, `SFU_APP_NOT_FOUND`, `SFU_BAD_REQUEST`, `SFU_PAYLOAD_TOO_LARGE`, `SFU_SESSION_GONE` (410), `SFU_NOT_READY` (425), `SFU_NEGOTIATION_CONFLICT` (406), `SFU_TRACK_NOT_FOUND`, `SFU_TRACK_EMPTY`, `SFU_TRANSIENT`, `SFU_UNAVAILABLE`, `SFU_INTERNAL`.
- Retries: only `GET /sessions/{id}`, forced `tracks/close`, and items flagged `retryable_transient_error`; bounded exponential backoff. **Never** retry `sessions/new`, `tracks/new`, `renegotiate`.
- Never put the secret, SDP or response bodies in logs or error messages.

Tests (must pass):
- request shape for each operation matches the OpenAPI examples exactly;
- HTTP 200 with a failed item surfaces an error and preserves successful items;
- per-code mapping table;
- timeout aborts and reports `SFU_UNAVAILABLE`;
- retry only on the allowed operations; no retry on `tracks/new`;
- queue serializes same-session tasks, runs different sessions concurrently, survives a rejected task, and cancel drops queued work;
- secret absent from every thrown message.

Exit: `npx vitest run apps/server/src/lib` and `npm run typecheck` green. No Cloudflare network needed.

## 3. Task 2: VoiceService

Files (new, `apps/server/src/room/voice/`): `types.ts`, `VoicePermissions.ts`, `VoiceState.ts`, `VoiceSessions.ts`, `VoiceCleanup.ts`, `VoiceEvents.ts`, `VoiceService.ts` (+ tests).
Files (edited, only after D2): `packages/shared/src/engine.ts` (optional `voice?: { isAlive }`), `packages/shared/src/games/werewolf/index.ts` (implement it from `state.alive`), `apps/server/src/env.ts`, `apps/server/wrangler.jsonc`, `apps/server/src/room/GameRoom.ts` (the 7 integration points in architecture §5.3).

Design points that must be implemented exactly:
- Ports: `storage {get,put,delete,list}`, `sfu`, `clock`, `emit`, `rooms snapshot`. No `cloudflare:workers` import.
- `reconcile(room)` is pure and returns storage writes; merged into the existing `persist()` put (atomic with the game state).
- Persisted negotiation lease with 10 s expiry; stale answers rejected by token.
- Alarm merged into `armAlarm()` (the DO has one alarm; voice must not be deleted by `deleteAlarm()`), cleanup retries with backoff and attempt cap.
- Heartbeat persisted at most every ~20 s per participant; wake grace.
- Cap 50 enforced before any SFU call; idempotent join/leave/close.

Unit tests (must pass):
Permissions: living can publish; dead cannot publish but can subscribe; spectator cannot publish but can subscribe; resurrection restores publish (fake engine); lobby/finished lets seated players publish (D4); player who left mid-match is a spectator.
Lifecycle: stale `epoch` rejected; another room's session id unusable (isolation); unauthorized subscription ignored; 51st participant rejected; duplicate join/leave idempotent; cleanup retry succeeds after a first failure; dead player's `publisher.mid` is force-closed once and only once; TOCTOU (permission revoked during `publish`) closes the new track; heartbeat expiry withdraws the publication; lease expiry replaces the subscriber session; stale answer token rejected; alarm time is the minimum of voice and game timers.
Werewolf: the `voice.isAlive` hook agrees with `state.alive` for alive, dead, and unknown ids.

Exit: voice unit tests + existing `npx vitest run` green; `npm run typecheck`. Smoke (needs D7): `wrangler dev` starts and `GET /voice` returns `enabled:false` without secrets and `enabled:true` with them.

## 4. Task 3: API, protocol, migration

Files (new): `apps/server/src/api/voice.ts` (routes + zod schemas), `apps/server/migrations/0010_voice_rooms.sql`, tests `voice.test.ts`.
Files (edited): `apps/server/src/api/router.ts` (register routes; heartbeat route skips the D1 limiter; per-route body cap for the two SDP routes), `apps/server/src/api/core.ts` (route options), `packages/shared/src/protocol.ts` (`voice.*` union members only), `apps/server/src/room/GameRoom.ts` (forward `/voice/*`, send `voice.snapshot` on connect), `docs/API_SPEC.md` pointer.

Routes (all under `/api/v1/rooms/:roomId/voice`, cookie + `x-gp-csrf`, zod, membership check): `GET ""`, `POST join|publish|subscribe|subscribe/answer|subscribe/sync|heartbeat|leave`. Moderation mute/unmute stays **deferred** (no kick/mute concept exists in `GameRoom`).

Migration `0010_voice_rooms.sql`: table `voice_sessions(id, room_id, user_id, participant_type, joined_at, left_at, leave_reason, publisher_session_id, subscriber_session_id)` with indexes on `(room_id, joined_at)` and `(user_id, joined_at)`. No SDP, no secrets, no per-heartbeat or mic-toggle data. Written from the DO with `waitUntil`, best effort, like `syncRoom`. Applied with the existing `db:migrate:*` scripts.

Tests (must pass): every route rejects missing CSRF header, unauthenticated, non-member and wrong room; body validation errors use the existing envelope; heartbeat does not touch D1 `rate_limits`; SDP routes accept a 20-section answer and reject oversize; `voice.snapshot` with 50 participants stays under 4,096 bytes; voice events do not bump `stateVersion`; existing protocol tests unchanged.

Exit: `npx vitest run`, `npm run typecheck`, `npm run db:migrate:local` applied cleanly on a fresh local D1.

## 5. Task 4: Frontend

Files (new): `apps/web/src/lib/voice-client.ts` (RTCPeerConnection + REST, no React), `apps/web/src/lib/useVoiceRoom.ts`, `apps/web/src/components/VoiceRoom.tsx`, `VoiceParticipant.tsx`, `VoiceControls.tsx`, `apps/web/src/lib/voice-client.test.ts`.
Files (edited): `apps/web/src/app/room/page.tsx` (one new panel; no redesign), `apps/web/src/app/room/room.css` (scoped voice styles), `apps/web/src/lib/room-socket.ts` (route `voice.*` messages to the hook without changing existing reducers).
Before writing any Next.js code, read the relevant guide in `apps/web/node_modules/next/dist/docs/` as required by `apps/web/AGENTS.md`.

UI (Vietnamese): mic on/off, speaker mute, mic permission state, connection state, participant count, ALIVE/DEAD/SPECTATOR labels, speaking indicator, reconnecting state, device errors, "Chỉ nghe" badge for dead players and spectators, autoplay "Bật âm thanh" button, mobile-friendly controls. Mic denied never blocks listening.

Tests (must pass): pure logic extracted and unit-tested (stale-revision/epoch handling, `mid → userId` mapping, subscription diffing, mute semantics `enabled=false`); `npm run build` static export succeeds; board/chat components untouched (diff review).

Exit: `npm run typecheck`, `npx vitest run`, `npm run build` green.

## 6. Task 5: QA and release evidence

1. Automated: full `npx vitest run`, `npm run typecheck`, `npm run build`.
2. Two-browser integration against a **dev** SFU app (needs D7 and a human with two browsers/mics, or Playwright with fake media devices): join; audio both ways; dead player stops publishing but still hears; resurrection (synthetic) restores mic; refresh reconnects; mic denied still listens; host/room close cleans up (verify via `GET /sessions/{id}` shows tracks inactive).
3. Early risk probes, run first: mute with `enabled=false` for >60 s keeps the publication alive; real subscriber SDP size for 20 tracks; time to first audio.
4. Staged load tests at 5, 10, 20, 30, 50 participants (publishers capped at 20): connection success rate, time to first remote audio, end-to-end latency, packet loss, reconnect time, browser CPU/memory, SFU egress.
5. Staging smoke test documented step by step.
6. Deliverable docs: `VOICE_API.md`, `VOICE_DEPLOYMENT.md`, `VOICE_TEST_REPORT.md`, `VOICE_COST_ESTIMATE.md`, and the final report separating *Implemented / Tested / Not tested / Known limitations / Required Cloudflare configuration / Release blockers*.

Capacity claims are made only for sizes actually tested.

## 7. Required Cloudflare configuration (for the final report)
- Two SFU apps (dev, prod). Secrets: `REALTIME_SFU_APP_ID`, `REALTIME_SFU_APP_SECRET` via `wrangler secret put` / `.dev.vars`.
- Optional var `VOICE_HEARTBEAT_TIMEOUT_MS` (default 45000).
- No new DO class, no new `migrations` tag, no R2, no new dependency.
- Remote D1: `npm run db:migrate:remote -w @gp/server` for `0010`.
- Check the Workers plan's subrequest limit before the cleanup-burst test.

## 8. Rollback
Voice is inert without the SFU secrets (`enabled:false`). Disabling = remove the secrets. Schema change is one additive table, safe to leave in place. Engine/protocol changes are additive and optional.

## 9. Not planned (explicit non-goals)
Phase-gated voice (night/wolves), recording, video/screen share, P2P mesh, a second voice Durable Object, host mute/kick UI, TURN credentials, changing the 20-player limit, touching other games or the root `/ma-soi/` app.
