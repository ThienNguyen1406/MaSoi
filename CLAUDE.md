# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Ma Sói (Werewolf) role-dealing app for a Vietnamese play group: players draw roles on their phone (`/ma-soi/`), the game master runs the game (`/gm.html`). The site root `/` is the Làng Béo landing page (`public/index.html` + `css/landing.css`) linking to `/ma-soi/` and to the Game Hub at `game.langbeo.click` (`game-platform/`). `public/ma-soi/index.html` has `<base href="/">` so its relative asset URLs stay root-relative. All UI text and API error messages are in Vietnamese.

**[CONTRACT.md](CONTRACT.md) is the design source of truth**: game rules, REST API shapes, realtime messages, and the real Google Sheet layout. Read it before changing behavior. Its "REAL Google Sheet layout" section overrides the older "Google Sheets" section above it.

## Commands

```
npm install
npm run db:migrate:local         # apply migrations/ to the local D1
npm run dev                      # wrangler dev, http://localhost:8787 (GM user "admin", password in .dev.vars)
npm test                         # unit tests: node --test "test/*.test.js"
node --test --test-name-pattern "scanResults" test/sheets.test.js   # a single test
node test/smoke.mjs [baseUrl]    # end-to-end against a running dev server with a FRESH local D1
npm run deploy                   # deploys worker "wolf-ghost" (the only real app)
npm run db:migrate:remote
```

`.claude/launch.json` runs dev with a test copy of the Sheet (`--var SHEET_ID:…`). With Google keys in `.dev.vars`, ending a game locally (including the smoke test) **writes to whatever SHEET_ID is set**. Run the smoke test on a separate DB and a Sheet copy (see README). To test GM and player at once on one machine, open one on `localhost` and the other on `127.0.0.1`, since cookies are per host.

`scripts/` holds dev-server helpers: bot players (`bots.mjs`, `sim-players.mjs`, `bot-sim.mjs`) and secret setup (`set-google-key.mjs`, `set-remote-secrets.mjs`).

## Game Hub (`game-platform/`)

A separate app with its own rules in [game-platform/CLAUDE.md](game-platform/CLAUDE.md): npm workspaces (`packages/shared` game engines, `apps/server` Worker + `GameRoom` Durable Object + D1 `game_platform`, `apps/web` Next.js static export served by the Worker), TypeScript strict, vitest. It is the one place in this repo where a build step and npm dependencies are allowed. Run its commands from `game-platform/`: `npm test`, `npm run typecheck`, `npm run build`, `npm run db:migrate:local`, `npm run deploy` (worker `game-platform`, custom domain `game.langbeo.click`), and remote migrations with `npm run db:migrate:remote -w @gp/server`. Third-party code is tracked in `THIRD_PARTY_NOTICES.md`, game look in `docs/GAME-UI.md`, bridge and ownership notes in `docs/IMPLEMENTATION.md`.

- Local dev: the `game-hub` entry in the root `.claude/launch.json` (port 8790). It passes `--local-upstream localhost:8790`, because otherwise wrangler rewrites the WebSocket `Origin` to the production route and the room returns 403 `BAD_ORIGIN`. Test two players with `localhost` and `127.0.0.1` tabs.
- Games are registered in three places that must agree: `packages/shared/src/games/index.ts` (engines), `apps/web/src/games/index.ts` (board views) and a D1 row in `apps/server/migrations/` (name, player range, `enabled`). Hide a game by setting `enabled = 0` in a new migration.
- GameNest games (Apache-2.0) are vendored CommonJS modules wrapped by `gamenest/adapter.ts`, with browser renderers running in an iframe (`apps/web/public/gamenest/`). Files with a `// Game Hub:` line hold the Vietnamese edits; `scripts/vendor-gamenest.mjs` never overwrites them, even with `--force`. Engine error keys get their Vietnamese text in `packages/shared/src/games/gamenest/errors-vi.ts`; renderer UI text sits in each renderer's own `__LANG.vi` table.
- Do not copy code from repos without a licence (the cloned Ludo and gamehub24 sources); Tiến lên, Phỏm, Mậu binh and Ô ăn quan are written from scratch.

## Constraints

- Ma Sói app (everything outside `game-platform/`): plain ES modules. **No framework, no build step, no npm runtime dependencies** (only `wrangler` as a dev dependency). The frontend in `public/` is served as-is.
- Deploy target is `wolf-ghost.lumen-presence.workers.dev`. The old worker `ma-soi` is only a redirect (`redirect-ma-soi/`, deploy with `-c redirect-ma-soi/wrangler.toml`). **Never deploy the main app with `--name ma-soi`**: two workers on the same D1 both ran the cron and fought over the Sheet.
- Schema changes go in a new numbered file in `migrations/`.

## Architecture

One Cloudflare Worker (`src/index.js`) serves the JSON API, the static frontend (Workers static assets from `public/`, with `run_worker_first` for `/api/*` and `/ws`), and a cron every 5 minutes.

- **Routing**: each `src/api/{public,player,gm}.js` exports `routes = [[method, '/api/path/:id', handler]]`. `:params` are always numeric. `index.js` does auth by path prefix (`/api/gm/*` needs a GM cookie, or the assistant GM cookie for the Game tab routes in `ASSIST_ROUTES`; `/api/player/*` a player cookie), parses JSON, and hands the handler a context `c` with `env, body, params, player`. `c` also has `c.bg(promise)` for background work that never fails the request (Sheets sync), `c.changed()` (broadcast "refetch" to everyone) and `c.emit(to, msg)`. Throw `HttpError` via `fail(status, msg)` from `src/game.js`.
- **State lives in D1** (`env.DB`). `src/game.js` has the shared queries and game rules: atomic stock taking (`used < quantity` and `meta.changes === 1`), assignments, Hóa Sói (transform to Sói Con), and `session_events` logging. Every in-game change writes an event.
- **Realtime**: one Durable Object `Room` (`src/room.js`, hibernation WebSockets tagged `gm` / `player:<id>` / `all`). Messages never carry role data. Clients just refetch on `{type:'changed'}`.
- **Auth** (`src/auth.js`): HMAC-signed `ms_auth` cookie, `{r:'gm'}`, `{r:'assist'}` (quản trò phụ: Game tab only, password secret `ASSIST_PASSWORD`) or `{r:'player', id}`. Players have no password. Each game they pick a 3-digit code, sent as the `X-Pin` header, before the server reveals their role (`src/api/player.js`).
- **Google Sheets / Drive** (`src/sheets.js`, service account JWT via WebCrypto, REST via `fetch`): D1 is written first, then the sync runs in `c.bg`. Failures go to `sync_jobs` and the cron retries them (`retryFailed`). The cron also runs `autoImport` (roles from tab `Main` plus card images from the Drive folder `ROLE_IMAGES_FOLDER`; players from `Profile`). The Sheet is a formula-heavy dashboard edited by hand: **never clear or rewrite whole tabs**. Result rows (season tab and `History`) are laid out from each tab's header row and found again by their **Day** value, the game start time. See CONTRACT.md for details.
- **Frontend**: `public/js/ui.js` (the `h()` DOM builder, `openModal`, role cards, the Drive thumbnail URL helper), `api.js` (fetch wrapper that adds `X-Pin`, and the WebSocket), `player.js`, `gm.js`. `public/so-tay/` is a copied static role handbook, opened in a popup iframe from the "📖 Sổ tay" button. Frontend modules with pure logic (e.g. `rolelist.js`) have no DOM access so `test/` can import them in node.
- **Styling**: follow [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md). `public/css/theme.css` imports `tokens.css` → `base.css` → `gm.css` → `board.css`; hex colours live **only** in `tokens.css`. Seasonal overlays are `css/season-<name>.css`, chosen by the `SEASON` constant in `public/js/theme.js` (holidays switch on by date; `?season=` / `?date=` preview them).
