# Implementation decisions and agent contract

Read this with the spec docs in `docs/`. Where this file is more specific, it wins (decisions below were made by the integration owner).

## Decisions (MVP)

| Topic | Decision | Why |
|---|---|---|
| Repo | `D:\MaSoi\game-platform`, npm workspaces: `packages/shared`, `apps/server`, `apps/web` | Requested location; separate from the Ma Sói app at repo root |
| Next.js on Cloudflare | **Static export** (`output: 'export'`) to `apps/web/out`, served by the same Worker as static assets. All pages are client components; dynamic data via `/api/v1`. Room page uses a query string: `/room/?id=<roomId>` (no dynamic segments). | No beta adapter (OpenNext) needed; spec DEPLOYMENT §10 asks to avoid unverified adapters |
| Deployment units | **One Worker** (`apps/server`): API + `GameRoom` DO + static assets. | Simplest for MVP, no Worker-to-Worker hop. Spec DEPLOYMENT §3 suggests separate units: deviation, revisit at Phase 7 |
| Sessions | Opaque random token in HttpOnly `Secure` `SameSite=Lax` cookie `gp_session`; D1 stores SHA-256 hash in `user_sessions.refresh_token_hash`. 30-day sliding expiry; `/auth/refresh` rotates the token; logout revokes. CSRF: state-changing requests must send header `x-gp-csrf: 1` (cookie is SameSite=Lax + custom header forces CORS preflight). | Spec SECURITY §2, smallest correct version |
| Passwords | PBKDF2-SHA256 via WebCrypto, 100 000 iterations (Workers max), 16-byte salt, stored `pbkdf2$100000$<salt b64>$<hash b64>`; constant-time compare. | Native in Workers; Argon2 needs WASM package not yet verified |
| Validation | `zod` (v4) for every request body, WS message and engine action. | Spec |
| Randomness | `cryptoRng` from `@gp/shared/rng` in the DO; `seededRng` only in tests. | Spec |
| Join ticket | `apps/server/src/lib/ticket.ts` (done): HMAC, 60 s TTL, room-bound. DO enforces single use by storing `jti` until `exp`. Passed as `?ticket=` on the WS URL (short-lived, single-use: allowed by API_SPEC §5). | |
| Chat | Lives only in the DO (last 50 messages per channel kept in DO storage). Not written to D1 in MVP. | DATABASE.md: persist chat only if needed |
| Admin | `users.role = 'ADMIN'`, set manually in D1. | |
| Language | All UI text and error **messages** Vietnamese; error **codes** stable English UPPER_SNAKE. | Same as the Ma Sói app |

## Shared contracts (owned by integration owner — do NOT edit; ask in your report if you need a change)

- `packages/shared/src/engine.ts` — `GameEngine` interface (spec §1 + `ctx`, timers, leave, chat channels).
- `packages/shared/src/protocol.ts` — WS messages, `RoomView`, `TicketClaims`.
- `packages/shared/src/rng.ts`, `packages/shared/src/games/index.ts` (registry), `packages/shared/src/index.ts`.
- `apps/server/src/index.ts`, `env.ts`, `wrangler.jsonc`, `lib/ticket.ts`, `lib/http.ts`, `migrations/0001_init.sql`.
- `apps/web/src/games/types.ts` (`GameViewProps`), `apps/web/src/games/index.ts`, `next.config.ts`, `src/app/layout.tsx`.
- Root `package.json`, `tsconfig.base.json`, `vitest.config.ts`. **Never run `npm install`**: every dependency is already installed (zod, chess.js, next, react, vitest, wrangler). Need another one? Say so in your report.

## Internal API between API Worker and GameRoom DO

The DO is addressed by `env.GAME_ROOM.idFromName(roomId)`. Internal calls use `stub.fetch('https://room/<path>', { method:'POST', body: JSON })`; they are only reachable from the Worker (the public `/ws/rooms/:id` route only forwards WebSocket upgrades: the DO must reject any non-upgrade request whose URL path starts with `/ws/`, and must reject internal paths coming from `/ws/...`).

| Path | Body | Effect / response |
|---|---|---|
| `POST /init` | `{ roomId, roomCode, gameCode, hostUserId, hostName, visibility, maxPlayers, settings }` | Idempotent. Creates room state `WAITING`. 200 `{ ok:true }` |
| `POST /leave` | `{ userId }` | Same as WS `room.leave`. 200 `{ ok:true }` |
| `POST /settings` | `{ userId, settings, maxPlayers? }` | Host only, only in `WAITING`; settings already parsed by `engine.parseSettings`. 200 `{ room: RoomView }` or 4xx error envelope |
| `GET /view` | — | 200 `{ room: RoomView }` (public info only) |
| WS upgrade `/ws/rooms/:id?ticket=` | — | See protocol.ts |

## D1 writes ownership

- API agent: `users`, `user_profiles`, `user_sessions`, `guest_accounts`, `game_rooms` (INSERT at create, settings), `reports`, `user_bans`, `audit_logs`, `rate_limits`, `games` (admin toggle).
- Realtime agent (from the DO): `game_rooms.status/player_count/updated_at`, `room_players`, `matches`, `match_players`, `user_statistics`. Result commit is idempotent: `matches.result_id` = `<matchId>:result`; use `INSERT ... ON CONFLICT DO NOTHING` and only update stats when the match row was newly finished (one `db.batch`). After success set `resultCommitted=true` in DO storage; retry from the alarm if D1 failed.

## Game rules frozen for MVP (engine agents implement exactly this; document in your engine file header)

- **Caro**: 15x15 default (`settings.size` 10–19), freestyle: 5 **or more** in a row wins (overline counts), no Renju restrictions, X (seat 0) moves first, draw when board full. Actions: `{type:'place', x, y}`, `{type:'resign'}`. Optional turn clock `settings.turnSeconds` (0 = off, else 10–120): on timeout the player loses.
- **UNO**: 108-card deck. Deal 7. Flip first card; if Wild Draw Four flip again; first-card action effects apply (Skip/Reverse/Draw Two/Wild — Wild: first player picks colour on their turn via playing any card, i.e. treat colour as "any"). Draw is allowed even with a playable card; after drawing 1 the player may play that drawn card if playable, otherwise turn passes (`pass`). No stacking. Wild Draw Four may be played at any time, **no challenge** in MVP. UNO call: a player who ends a play with 1 card must have sent `{type:'play', ..., uno:true}`; otherwise any other player may `{type:'catch', targetId}` before the next player acts → target draws 2. Empty draw pile: reshuffle discard except top card; if still empty, draw is skipped. 2 players: Reverse acts as Skip. Game ends when one player empties their hand (one round, no points race; scores = sum of card points left in others' hands). Actions: `play {cardId, color?, uno?}`, `draw`, `pass`, `catch {targetId}`. Turn clock `settings.turnSeconds` (0 off, else 15–90): on timeout auto-draw-and-pass.
- **Chess**: `chess.js` (BSD-2-Clause, v1.4.0 installed) for rules. Clocks: `settings.minutes` (1–60, default 10), `settings.increment` (0–30 s, default 0), server timestamps; flag on timeout → loss (draw if opponent has insufficient material). Actions: `move {from, to, promotion?}`, `resign`, `offer_draw`, `accept_draw`, `decline_draw`. Seat 0 is white.
- **Werewolf (Ma sói)**: 6–20 players, automated (no human GM). Roles MVP: Sói (wolf), Dân làng (villager), Tiên tri (seer: learns one player's team each night), Bảo vệ (guard: protects one player per night, not the same player two nights in a row, may protect self), Phù thủy (witch: one heal potion, one kill potion, whole game). Host config `settings.roles: {wolf, seer, guard, witch}` counts (villagers fill the rest; validate wolves ≥1 and < half). Phases: `NIGHT` (wolves vote a target — majority of living wolves, tie = no kill; seer, guard act; then witch sees the victim and may heal/kill) → `DAY` (announce deaths) → `VOTING` (each living player votes or abstains; plurality eliminated; tie = nobody) → win check → `NIGHT`. Timers: `settings.nightSeconds` (default 45), `daySeconds` discussion (default 120), `voteSeconds` (default 45); phase ends early when all required actors acted. Win: villagers when no wolves alive; wolves when living wolves ≥ living non-wolves. Chat channels: `all` (living players by day; nobody at night), `wolves` (living wolves, any phase), `dead` (dead players + spectators read). Dead players cannot act or vote. Reveal role on death publicly. Vietnamese role names and descriptions may reuse wording from the Ma Sói app in `D:\MaSoi\CONTRACT.md` / `D:\MaSoi\public\so-tay\` (same owner, our own source).

## File ownership per agent

| Agent | Owns (create/edit only these) |
|---|---|
| API | `apps/server/src/api/**`, `apps/server/src/lib/{auth,password,session,rate-limit,db}.ts` (+ tests), new migrations `apps/server/migrations/0002_*.sql` and up |
| Realtime | `apps/server/src/room/**` (+ tests) |
| Web | `apps/web/src/app/**` (except `layout.tsx`), `apps/web/src/lib/**`, `apps/web/src/components/**`, `apps/web/src/app/globals.css` |
| Caro / UNO / Chess / Werewolf | `packages/shared/src/games/<code>/**` (engine + `*.test.ts`) and `apps/web/src/games/<code>/**` (board UI) |

## Commands (run from `D:\MaSoi\game-platform`)

```
npm run typecheck          # all workspaces
npx vitest run             # all unit tests;  npx vitest run packages/shared/src/games/uno  for one folder
npm run build              # next static export -> apps/web/out
npm run db:migrate:local   # local D1
npm run dev                # wrangler dev on :8787 (serves apps/web/out + API + WS)
npm run dev:web            # next dev on :3000 (proxies /api to :8787)
```

## Protocol notes (settled at integration)

- `game.action_accepted {requestId}` is the generic ack for every successful client request (ready, start, leave, rematch, action). Chat has no ack: the sender receives its own `chat.message`.
- No separate `room.player_joined` / `room.player_left` / event sequence: every saved change (room or game) bumps `stateVersion` and sends `room.updated`. Clients ignore messages with an older `stateVersion`.
- Players who leave mid-match disappear from `room.players`; the game's public state still lists them.
- Outcome `reason` may be a stable English code (caro, chess, DO `opponent_left`) or Vietnamese text (uno, werewolf); the web maps codes with `reasonText()` in `apps/web/src/lib/settings.ts`.

## GameNest games (iframe bridge)
- Server: `packages/shared/src/games/gamenest/adapter.ts` wraps each vendored CommonJS module as a `GameEngine`
  (`fromGameNest`). It works on a `structuredClone`, swaps `Math.random`/`Date.now` for `ctx.rng`/`ctx.now`
  during module calls, maps `handleMove` error keys to Vietnamese (`errors-vi.ts`), and forces `_lang = 'vi'`.
  Per-game options (players, outcome, onLeave, settings) live in `gamenest/games/<code>.ts`.
- Web: every GameNest code uses `apps/web/src/games/gamenest/View.tsx`, which embeds
  `/gamenest/play.html?game=<code>` (same origin). Messages, origin- and source-checked on both sides:
  parent → iframe `gn:state {view, seat, players}`, `gn:error {message}`; iframe → parent `gn:ready`, `gn:move {data}`.
  The iframe never decides anything: moves go to the server as normal actions.
- Re-vendoring: `node scripts/vendor-gamenest.mjs <GameNest checkout>` only adds missing files; `--force` refreshes
  existing ones but always skips files containing `// Game Hub:` (our Vietnamese edits). Delete a file to re-vendor it.
- Local dev: wrangler rewrites the `Origin` header to the production route host unless started with
  `--local-upstream localhost:<port>` (the root `.claude/launch.json` `game-hub` entry does this).
