# System Architecture

## 1. Decision

Use a TypeScript-first Cloudflare serverless architecture:

- Web: Next.js + TypeScript.
- HTTP backend: Cloudflare Workers.
- Realtime: Durable Objects with WebSocket.
- Persistent relational data: Cloudflare D1 (SQLite).
- Object storage: R2.
- Optional cache/config: Workers KV only when a measured use case exists.
- Scheduled maintenance: Cron Triggers.
- Local development: Wrangler with local D1/DO simulation.

No VPS, ASP.NET Core, Colyseus, Redis or PostgreSQL in MVP.

## 2. Components

### Web application
- Public pages, auth, lobby, room and game interfaces.
- Presentation state only; no game authority.
- Obtain session credentials through secure auth flow.
- Connect to room WebSocket using short-lived join ticket.
- Reconcile state versions and display reconnect status.

### API Worker
- Authentication and sessions.
- User profiles and social graph.
- Game catalog and room discovery.
- Room creation metadata and join-ticket issuance.
- Match history, statistics and leaderboard queries.
- Reports, moderation and admin APIs.
- Validation, rate limiting and request logging.

### GameRoom Durable Object
One DO instance per active room.

- Own authoritative state machine.
- Accept WebSocket connections.
- Validate identity and membership.
- Validate every game action.
- Apply actions through game engine.
- Maintain state version and event sequence.
- Filter public/private state per recipient.
- Persist recovery data in its own SQLite storage.
- Handle disconnect, reconnect, host departure and timeout.
- Commit result to D1 idempotently.

Do not create one DO per player or one global DO for every room.

## 3. DO persistence and recovery

Persist:
- Room ID, game code, config and status.
- Match ID and state version.
- Serialized game state, including secret state in protected DO storage.
- Player identities, seat assignments and readiness.
- Event sequence and idempotency records.
- Timer deadlines as timestamps.
- Match completion status and result commit marker.

On initialization:
1. Load persisted room metadata/state.
2. Rebuild engine instance.
3. Reconcile connected sockets.
4. Re-arm alarms using persisted deadlines.
5. Mark room recoverable or close safely if corrupt.

Use DO SQLite transactions for related state writes. Do not assume RAM survives hibernation/eviction.

## 4. WebSocket and hibernation

- Use Durable Objects WebSocket Hibernation API where supported.
- Attach minimal non-secret routing metadata to sockets.
- Restore per-socket context from attachments after wake.
- Avoid permanently running timers/intervals that prevent hibernation.
- Use DO alarms for durable scheduled transitions.
- Persist deadlines before scheduling alarms.
- Define heartbeat and stale connection policy.
- Limit inbound message size and message rate.
- Validate Origin and join ticket before accepting socket.
- A reconnect is a new authenticated connection.
- Never trust client-supplied player ID.

Verify current Cloudflare WebSocket, hibernation, alarm and pricing documentation before implementation.

## 5. Persistence responsibilities

### D1
Users, profiles, friendships, room directory/metadata, match summaries/results, selected safe events, statistics, rankings and moderation.

### DO SQLite
Active room state, current game state, seats, reconnect data, event sequence, idempotency and timer deadlines.

### R2
Static assets. Validate file type/size and generate object keys server-side. Avatars are the exception: R2 is not enabled on the account, so they sit in D1 table `avatar_images` (each at most 512 KB, cropped to 256 px by the client).

### Avoid
- Writing every WebSocket packet to D1.
- Storing binary assets in D1.
- Treating KV as strongly consistent room state.
- Assuming cross-database atomic transactions between DO storage and D1.

## 6. Match result consistency

1. DO marks match finished and persists final result with stable `result_id`.
2. DO commits result to D1.
3. D1 has unique constraints on `result_id` and `match_id`.
4. Retry returns existing result instead of duplicating it.
5. DO persists `result_committed=true` after acknowledgement.
6. Reconciliation job finds stale uncommitted results where possible.

Do not claim atomicity across DO SQLite and D1.

## 7. Room lifecycle

`CREATED -> WAITING -> STARTING -> PLAYING -> FINISHED`

Alternative terminal states: `CANCELLED`, `EXPIRED`.

- Only host/admin changes settings.
- Start requires valid player count and readiness policy.
- Host departure triggers deterministic transfer or cancellation.
- Empty waiting rooms expire after configured TTL.
- Active matches are not silently deleted.
- A player cannot occupy two seats.
- Capacity and game limits enforced server-side.

## 8. Authentication boundary

- API Worker issues signed access tokens or opaque session credentials.
- Prefer secure HttpOnly SameSite cookies for browser sessions where topology allows.
- For WebSocket, issue short-lived single-use/replay-protected room ticket.
- DO validates signature/claims and room binding.
- Do not put long-lived refresh tokens in URL query strings.
- Rotate signing keys and support key IDs.

## 9. Scaling

- Each room is an independent DO shard.
- Global queries stay in API/D1, not room hot path.
- Cache static catalog at edge.
- Paginate history and leaderboard.
- Batch writes.
- Measure CPU, DO duration, WebSocket count, messages/sec and storage.
- Load test realistic room sizes and patterns.

## 10. ADRs

- ADR-001: Cloudflare-first for MVP to avoid VPS operations.
- ADR-002: D1 for platform data; DO SQLite for active-room recovery.
- ADR-003: One DO per room.
- ADR-004: TypeScript game engines, server-authoritative.
