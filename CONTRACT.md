# Ma Sói – Implementation contract (source of truth for all agents)

Requirements: `D:\requirements_ma_soi (1).md`. Schema: `migrations/0001_init.sql` (do not change without telling the lead).
Stack: one Cloudflare Worker (`src/`) serving API + static frontend (`public/`, Workers static assets), D1 (`env.DB`),
Durable Object `Room` (`env.ROOM`, single instance `idFromName('room')`) for WebSockets, cron every 5 min.
Plain JS (ES modules), **no frameworks, no build step, no npm runtime deps**. UI text in Vietnamese.

## Decisions for the open questions (§14)
1. **Duplicate emoji**: `players.suffix` (1,2,3… per emoji). Label = `emoji` + (`#suffix` if >1) + ` ` + `name`.
   Login: player types emoji or name → `lookup` returns matching non-locked profiles → player picks one. No password (casual game).
2. **Two phases**: session `draft` (GM configuring) → `open` (players join + draw roles) → `playing` (game started, GM-only role ops) → `ended`.
   `paused` is a flag orthogonal to status. Random/request allowed only when `status='open' AND paused=0`.
3. **Request conflict**: when a request is created, if `pending requests for that role > remaining (quantity-used)`,
   ALL those pending requests become `conflict`; affected players get a `conflict` WS message and must Random. Role stays in stock.
4. **Delete player**: hard delete (CASCADE removes history) after a GM confirm dialog. `locked` is the soft alternative.
5. **Role out of stock**: shown in the request list as disabled with "Hết". Random disabled when total remaining = 0.
6. **One pending request per player** (unique index). Player may cancel it.
7. **Players see the full catalog of roles in the current session** (name, image, description, faction, remaining).
8. **Replacement**: old assignment `active=0, ended_reason='replaced'`, old membership `status='left'`; new player gets a new
   assignment with the same role (`source='replace'`, no stock change). Old player's history shows the match with "Rời trận".

Other rules:
- Join: player presses "Tham gia" → membership `pending`; GM approves (or "Duyệt tất cả"). GM-added players are `approved` directly.
- Stock: every assignment takes stock via `UPDATE session_roles SET used=used+1 WHERE session_id=? AND role_id=? AND used<quantity`
  and checks `meta.changes===1` (atomic, no double-assign). Ending/changing an assignment releases stock (`used-1`), except
  `replaced` (role moves to the new player). Unique index guarantees ≤1 active assignment per player per session.
- **Random is decided on the server** (`crypto.getRandomValues`, weighted by remaining). Retry on lost race (max 5).
- **Hóa Sói**: end active assignment (`transformed`, release stock), give "Sói Con" (role named exactly `Sói Con`, not deleted);
  if no Sói Con stock, auto-increase its quantity by 1. Log event with `{from, to}`.
- **Revive** (`life='revived'` = "Active" button): keeps role. GM may change role afterward via assign endpoint.
- GM role change on a player who already has a role: old assignment `active=0, ended_reason='changed'`, release stock, new one `source='gm'`.
- Every in-match change writes a `session_events` row: `join, assign, request_approved, conflict, death, revive, transform, replace, role_change, late_add, pause, resume, end`.
- **Ended screen**: player state after end does NOT include the role; role is visible only in history.
- Sheets: D1 first, then `ctx.waitUntil(sync…)`. Sheets failures never fail the API call.

## Auth
- Cookie `ms_auth` = `base64url(JSON payload).base64url(HMAC-SHA256(payload, env.AUTH_SECRET))`, HttpOnly, SameSite=Lax, Path=/, 30 days.
  Payload `{ r:'gm' }`, `{ r:'assist' }` (assistant GM, "quản trò phụ") or `{ r:'player', id }`. Locked or deleted player → 401.
  The assistant GM may call only the routes the GM page's Game tab uses (`ASSIST_ROUTES` in `src/api/gm.js`); any other `/api/gm/*` → 403. It shares the GM's WebSocket tag.
- GM credentials: `env.GM_USERNAME` / `env.GM_PASSWORD` (constant-time compare).
- `/api/gm/*` requires GM; `/api/player/*` requires player. Errors: `{ "error": "message in Vietnamese" }` with 400/401/403/404/409.

## REST API (JSON in/out)
Common shapes:
- `Player = { id, emoji, name, suffix, label, locked }`
- `Role = { id, name, image_url, description, faction }` (`image_url` may be a Google Drive share link; frontend converts
  `drive.google.com/file/d/<ID>/...` or `?id=<ID>` → `https://drive.google.com/thumbnail?id=<ID>&sz=w800`)
- `SessionRole = Role & { quantity, used, remaining }`
- `Session = { id, name, status, paused, created_at, opened_at, started_at, ended_at, winner_faction, mvp_player_id }` (Bonus and Thẩm Phán are per-player flags `session_players.bonus` / `.judge`)

Public / auth:
- `GET  /api/me` → `{ who:'gm' } | { who:'player', player: Player } | { who:null }`
- `POST /api/gm/login {username,password}` → `{ok:true, who:'gm'|'assist'}` + cookie. GM: `GM_USERNAME`/`GM_PASSWORD`; assistant: `ASSIST_USERNAME` + the password the GM set (D1 `settings.assist_password`, PBKDF2 hash), else the `ASSIST_PASSWORD` secret (with neither, assistant login is off).
- `PUT /api/gm/assist-password {password}` (main GM only, 6–100 chars) → `{ok:true}`. Stores the hash; the assistant cookie carries the password's `updated_at` (`v`), so every assistant session ends when it changes. Button 🔑 on the GM page.
- `POST /api/logout` → clears cookie
- `GET  /api/players/lookup?q=` → `Player[]` (emoji exact match OR name LIKE %q%, non-locked, max 20)
- `GET  /api/rules` → `[{no, text, group, note}]` from the Sheet tab `Rules (1)` (env `RULES_TAB`), cols A STT / B LUẬT / C HÌNH THỨC (group) / D BIỆN PHÁP XỬ LÝ (note); rows with an empty LUẬT are skipped. Cached in D1 `sheet_cache` (key `rules`), refreshed in the background when older than 5 min. Public; shown by the 📜 button (`rulesModal` in ui.js).
- `GET  /api/handbook` → `{roles:[{name, faction, f, img, how, func, passive, note, mvp, winrate, achv, diff, freq, act, title}]}` from the Sheet's `Main` tab (columns by header title), `img` = the role catalog's Drive image. Cached in D1 `sheet_cache` (key `handbook`), 5 min. Public; the handbook's 🔄 button (`public/so-tay`) saves it on the device (`localStorage.sotay_sync`) and merges it over the built-in role list. Each role also has `most`: who played it most, from the History tab (`parseRoleTops`, cached as `roletops`, 5 min).
- `/api/board` and `/api/gm/dashboard` fill a player's empty `mostRole` (Profile "Most Role") with their most played role from History, e.g. `"SÓI TRI 👁️‍🗨️ (12 trận)"`.
- `GET  /api/howto` → `{intro:[{row,text}], sections:[{row, title, head:{row,k,v}|null, terms:[{row,k,v}]}]}` (`row` = Sheet row) from the Sheet tab `How to play` (env `HOWTO_TAB`), range A1:C300: column A = intro lines, B alone = section title, B+C = glossary row (the first after a title is its header). Cached in D1 `sheet_cache` (key `howto`), 5 min like rules. Public; shown only on the player page by the ❓ button.
- `GET  /api/gm/howto` → same, read fresh from the Sheet (also refreshes the cache). `PUT /api/gm/howto {row, old:[A,B,C], next:[A,B,C]}` overwrites A:C of that row; `POST` with the same body inserts a new row below `row` (row 0 = top) and writes `next` there. Both re-read the tab first and answer 409 if row `row` no longer equals `old`. GM tab "Cách chơi".
- `GET  /api/hall` → `{title, asOf, players:[{tier, rank, emoji, name, game, win, winRate, mvp, bonus, points, topRank, achievement}]}` from the Sheet tab `All-stars` (A1:Z; A1 title, A2 date, row 3 header, players from row 4; columns found by header title: Honorary, Rank, Emoji, Nickname, Game, Win, Win rate, MVP, Bonus, Points, Best rank (or the older Top rank), Achievement). Cached in D1 `sheet_cache` (key `allstars`), 5 min like rules. Public; the player's 🏛️ button and the GM tab "Sảnh danh vọng" (`hallOfFame` in ui.js).
- `GET  /api/birthdays` → `Player[]` whose birthday is today in Vietnam time (UTC+7); 29/2 counts on 28/2 in non-leap years. Public, never returns the date itself. The frontend (`birthdayPopup` in ui.js) shows it once a day per device; `?bday=1` ignores that limit for testing.
- `POST /api/players/register {emoji,name}` → `Player` + cookie (suffix = max(suffix for emoji)+1). Triggers players sync.
- `POST /api/players/login {id}` → `Player` + cookie

Player (`/api/player`):
- `GET  /state` → `{ session: Session|null, membership: {status,life}|null, assignment: {role_id,role_name,role_faction,role_image,description,source,created_at}|null,
   request: {id, role_id, role_name, status}|null  /* latest request in this session */, roles: SessionRole[], canDraw: bool }`
  `session` = the current non-ended session, else null. `canDraw` = open && !paused && approved && no assignment && no pending request && total remaining>0.
- `POST /join` → membership
- `POST /random` → `{ assignment }`  (409 if not allowed / out of stock)
- `POST /request {roleId}` → `{ request }` (status may come back `conflict`)
- `DELETE /request` → cancel pending
- `GET  /history` → `[{ session_id, session_name, date, role_name, role_faction, winner_faction, won:bool, mvp:bool, bonus:bool, left:bool }]`

GM (`/api/gm`):
- Players: `GET /players?q=` → `Player[]` with `{games:int}`; `POST /players {emoji,name}`; `PATCH /players/:id {emoji?,name?,locked?}`;
  `DELETE /players/:id`; `GET /players/:id/history` (same shape as player history); `POST /players/import` → pulls Players tab from Sheets.
- Roles: `GET /roles` (non-deleted); `POST /roles {name,image_url,description,faction}`; `PATCH /roles/:id`; `DELETE /roles/:id` (soft).
- Presets: `GET /presets`; `POST /presets {name, roles:[{roleId,quantity}]}`; `DELETE /presets/:id`.
- Sessions:
  - `GET  /sessions?from=&to=&playerId=&roleId=` → ended + current sessions, newest first: `Session & { player_count, sync: {status,error,attempts}|null }`
  - `POST /sessions {name, roles:[{roleId,quantity}]}` → Session (409 if a non-ended session exists)
  - `GET  /sessions/last-config` → `[{roleId,quantity}]` from the most recent session (for "tải lại cấu hình phiên trước")
  - `GET  /sessions/current` → dashboard or `null`:
    `{ session, roles: SessionRole[], members: [{ player: Player, status, life, assignment|null, request|null }],
       requests: [{id, player: Player, role_id, role_name, status, created_at}] /* pending only */,
       stats: { total, assigned, unassigned, alive, dead, revived, roleUsed, roleRemaining, byFaction:{villager,wolf,neutral,solo} } }`
  - `GET  /sessions/:id` → detail for history: `{ session, members:[{player, status, life, assignments:[...all, incl. inactive]}], winners: Player[], mvp, bonus, events:[...] , sync }`
  - `PUT  /sessions/:id/roles {roles:[{roleId,quantity}]}` → replaces config; quantity must be ≥ used (400 otherwise)
  - `POST /sessions/:id/open` (draft→open) · `/start` (open→playing) · `/pause` · `/resume`
  - `POST /sessions/:id/end {winnerFaction, winnerIds:[], mvpId, bonusIds:[], judgeIds:[]}` → exactly 1 MVP; Bonus and Thẩm Phán optional, any number of players (Bonus may include the MVP); chosen players must be members. Written to the Sheet's BONUS and "THẨM PHÁN ⚖️" columns. Wolves: only living wolves win; the GM page pre-ticks dead wolves for Bonus. Triggers session sync.
  - `POST /sessions/:id/members/:playerId/undo-death` → undoes a "Chết" pressed by mistake: the player (and the couple partner who died with them) goes back to the life before that death; event `undo_death`, never counted as Hồi sinh. 409 if not dead. Hóa Sói only gives Sói Con (Hóa Sói Thường removed).
  - `POST /sessions/:id/members/:playerId/approve` · `DELETE /sessions/:id/members/:playerId` (remove pending/unassigned)
  - `POST /sessions/:id/members/approve-all`
  - `POST /sessions/:id/assign {playerId, roleId, increase?:bool}` → late add or role change; adds approved membership if missing;
     if no stock and `increase` → quantity+1 first; if no stock and not increase → 409 `{error, code:'OUT_OF_STOCK'}`
  - `POST /sessions/:id/members/:playerId/life {life:'alive'|'dead'|'revived'}`
  - `POST /sessions/:id/members/:playerId/transform`
  - `POST /sessions/:id/members/:playerId/replace {newPlayerId} | {emoji,name}`
  - `POST /sessions/:id/sync` → manual retry
- Requests: `POST /requests/:id/approve` (assigns if stock, else 409) · `POST /requests/:id/reject`
- Export: `GET /export?type=players|sessions|assignments` → CSV download (UTF-8 BOM so Excel shows Vietnamese).

## Realtime
- `GET /ws` (WebSocket upgrade). Worker verifies cookie, forwards to DO with header `X-Who: gm` or `X-Who: player:<id>`.
  DO uses the Hibernation API (`ctx.acceptWebSocket(ws, [tag])`, tags `gm` / `player:<id>` / `all`).
- Worker broadcasts by `env.ROOM.get(id).fetch('https://room/broadcast', {method:'POST', body: JSON.stringify({to, msg})})`,
  `to` = `'all' | 'gm' | ['player:3', …]`. Helper `broadcast(env, to, msg)` in `src/realtime.js`, called via `ctx.waitUntil`.
- Messages (server → client), clients **refetch** state on receipt (messages never contain secret role data):
  - `{type:'changed'}` → all; any session/roster/stock change
  - `{type:'request_new', playerLabel, roleName}` → gm; GM shows popup + plays sound
  - `{type:'request_conflict', roleName, playerLabels[]}` → gm; GM shows tranh chấp popup + plays sound
  - `{type:'assigned', source}` → that player; player refetches and plays reveal animation
  - `{type:'conflict', roleName}` → affected players; show "Có tranh chấp – hãy Random"
- Client sends `"ping"` every 30s; DO replies `"pong"` (use `setWebSocketAutoResponse`). Client auto-reconnects with backoff.

## Voice chat (Cloudflare Realtime SFU, audio only)

One global room, max 50 participants (49 players + GM). Coordinated by the `Room` DO (`src/voice.js`); D1 stays the source of truth for who may speak. Off unless `REALTIME_SFU_APP_ID` + secret `REALTIME_SFU_APP_SECRET` are set (then every call returns 503 `VOICE_DISABLED`).

- **Who may join**: GM, assistant GM, and approved players holding an active role in the open/playing session. Identity comes from the cookie only.
- **Permissions (server-side)**: GM, assistant, alive and revived players publish + listen; dead players listen only. Re-checked on every `{type:'changed'}`; a player who dies has the mic force-closed.
- **REST** (any logged-in role; body fields other than those listed are ignored). Error bodies carry `{error, code}`:
  - `GET /api/voice` snapshot `{rev, count, participants[]}`
  - `POST /api/voice/join` → `{connectionId, epoch, canPublish, canSubscribe, life, ...}`; a new join replaces the old connection (old epoch → 409 `VOICE_STALE_EPOCH`)
  - `POST /api/voice/publish` `{connectionId, epoch, mid, sdp}` → `{sdp}` (answer)
  - `POST /api/voice/heartbeat` `{connectionId, epoch, pubConnected, selfMuted}` every ~15 s; silent for 45 s = offline, then dropped
  - `POST /api/voice/sync` `{connectionId, epoch}` → `{sdp, token, tracks, reset?}`; the server picks which mics to subscribe to
  - `POST /api/voice/answer` `{connectionId, epoch, token, sdp}`; token is single-use
  - `POST /api/voice/leave` `{connectionId, epoch}` (idempotent)
  - Codes: VOICE_DISABLED 503, VOICE_NOT_ALLOWED 403, VOICE_FULL 409, VOICE_NOT_JOINED 409, VOICE_STALE_EPOCH 409, VOICE_LISTEN_ONLY 403, VOICE_ALREADY_PUBLISHING 409, VOICE_BUSY 409, VOICE_STALE_ANSWER 409, VOICE_PUBLISH_FAILED 502, SFU_* 502/503.
- **Realtime**: `{type:'voice', rev, ev:'joined'|'left'|'updated'|'pub'|'perm', pid, ...}` metadata only. SDP never goes over the WebSocket. On a gap in `rev`, refetch `GET /api/voice`.
- **D1**: `voice_events` (join/leave audit only).
- **Seats and room chat** (`src/api/room.js`, any logged-in role; players need an approved membership with an active role, dead players included). Sitting is separate from the mic.
  - `GET /api/room` → `{me, sessionId, seatCount, seats:[{seat, pid, name, emoji, nick}], chat:[{id, who, name, body, at}]}`. Seat 1 is always the GM and is never stored.
  - `POST /api/room/sit {seat}` (players, 2..seatCount; moves you if you already sit; 409 `SEAT_TAKEN`), `POST /api/room/stand`.
  - `POST /api/room/count {count}` GM or assistant GM: 20/30/40/50, never below the highest taken seat (409).
  - `POST /api/room/chat {text}` ≤300 chars, at most 5 messages per 10 s (429). The last 100 messages per game are kept.
  - Realtime: `{type:'room', ev:'seats'}` (refetch `GET /api/room`) and `{type:'room', ev:'chat', msg}`.
  - D1: `sessions.seat_count`, `voice_seats`, `chat_messages` (migration 0012).

## Google Sheets (`src/sheets.js`, owned by the integrations agent)
Exports used by the backend: `syncPlayers(env)`, `syncSession(env, sessionId)`, `retryFailed(env)`, `importPlayers(env)` → `{imported, updated}`,
and `exportCsv(env, type)` → `Response` (in `src/export.js`).
- Auth: service account JWT (RS256 via WebCrypto, `env.GOOGLE_SA_EMAIL`, `env.GOOGLE_SA_KEY` PEM), scope spreadsheets. Sheet = `env.SHEET_ID`.
- If `SHEET_ID` or creds are empty → mark job `synced`? NO: mark `failed` with error "Chưa cấu hình Google Sheets" and don't throw.
- Tab `Players` (A:D = ID, Emoji, Tên, Khóa): rewrite whole tab from D1 on each sync (idempotent). Import reads the same tab:
  rows with ID update that player; rows without ID are inserted.
- Tab `Results`: one row per (session, player) – `Session ID, Ngày, Tên phiên, Player ID, Emoji, Tên, Role, Phe, Phe thắng, Thắng(1/0), MVP(1/0), Bonus(1/0), Rời trận(1/0)`.
  Idempotent: delete existing rows with that Session ID then append (or rewrite tab). Existing score formulas read this tab.
- `sync_jobs` row per key: `syncing` → `synced` | `failed` (attempts+1, error). `retryFailed` (cron) retries failed jobs with attempts < 10.

## REAL Google Sheet layout (OVERRIDES the "Google Sheets" section above where they differ)
Sheet ID `1j4qlGdfN_KpGozXMlBDTRvfpQcuXTnqMD4CylQoIYMg` (in wrangler.toml `SHEET_ID`). It is a formula-heavy dashboard:
**never clear or rewrite whole tabs; only append rows / update specific cells.** Tab names are vars:
`PLAYERS_TAB="Profile"`, `RESULTS_TAB="Winter Season - 2026"`, `ROLES_TAB="Main"`, `ROLE_IMAGES_FOLDER="1pva500Wb0D2O0k5M-SGDy_1lNdHaSl0b"`.
- Faction labels in the sheet: `Phe Dân Làng`↔villager, `Phe Sói`↔wolf, `Phe Solo`↔solo, `Phe Đặc biệt`↔neutral.
- **Profile** (players): header on row 3, data from row 4. Col A `STT`, B `Emoji`, C `Name` (nickname = our `name`), D full name (ignore), other columns are formulas. Col E `Born` is the birthday, found by its row-3 title (`Born`, or `Sinh nhật` / `Ngày sinh` / `Birthday`) anywhere in A:AZ. Values are day/month in Vietnamese order (`18/07`, `06/01/2002`; ISO `1998-03-15` and a date cell formatted as a number, e.g. `40820`, also work). A year alone (`1989`) means no birthday. `importPlayers` copies it to `players.birthday` as `D/M`; an emptied cell clears it, a missing column leaves D1 untouched.
  Import: read B:C from row 4; match existing D1 player by (emoji,name); insert missing. Sync of a new player: append a row with A=next STT, B=emoji, C=name only.
  Edit: update B/C of the row matching the old (emoji,name). Delete: delete that row (`deleteDimension`). No `ID` column exists — match by emoji+name.
- **Winter Season - 2026** (results) and **History** (all seasons, `HISTORY_TAB`): the GM edits their columns, so rows are laid out
  **by each tab's own header row 1** (`buildResultRows`), never by fixed position. Known headers: `Player, Role, Team, Day, Match ID, Win, MVP, BONUS, HỒI SINH`;
  any other named column (XÁC SỐNG, THẨM PHÁN, COUPLE, PHẢN BỘI…) is a GM checkbox written `FALSE`. Columns past the header up to Q are written blank. No Note/`web#` column.
  One row per session member: Day = `dd/MM/yyyy HH:mm:ss` (Asia/Ho_Chi_Minh, session `started_at`), Match ID = max in the season tab + 1,
  HỒI SINH = `TRUE` if the player was ever revived (revive event), even if they died again. **Idempotency key = the Day value** (start time to the second):
  re-sync / result edit / delete finds the game's rows by Day (`scanResults`), reuses their Match ID and overwrites in place. New rows go right under the last
  row with a Player name (`lastPlayerRow`; empty rows below still hold FALSE checkboxes). Write with valueInputOption=USER_ENTERED.
  `PUT /api/gm/sessions/:id/result {winnerFaction, winnerIds, mvpId, bonusIds, judgeIds}` fixes an ended game's result and re-syncs it.
- **Main** (role catalog): header row 1: `STT, Role, Name, Faction, Cách chơi, Chức năng, Nội tại, Lưu ý, …`. Role names include emoji (e.g. `SÓI TRI 👁️‍🗨️`).
  New: `importRoles(env)` → `{imported, updated, images}`: upsert roles by name from Main (description = Cách chơi + Chức năng + Nội tại + Lưu ý, non-empty parts joined by blank lines;
  faction via the map above), then list Drive folder files (Drive v3 `files.list`, `'<folder>' in parents`, scope `drive.readonly`) named like `A1 - TẠP HOÁ.png`;
  match by normalized name (text after ` - `, strip extension and emoji, uppercase, collapse spaces) and set `image_url = https://drive.google.com/thumbnail?id=<fileId>&sz=w800`.
  Endpoint: `POST /api/gm/roles/import` (GM) → importRoles result. Frontend: button "Nhập role từ Sheet/Drive" in the Role tab.
- The seeded `Sói Con` stays required for Hóa Sói (if Main has a `SÓI CON …` role, Hóa Sói uses the role whose normalized name is `SÓI CON`).

## File ownership (agents must not edit each other's files)
- Lead: `CONTRACT.md`, `migrations/`, `wrangler.toml`, `package.json`, `.dev.vars`
- Backend agent: `src/index.js`, `src/auth.js`, `src/realtime.js`, `src/room.js`, `src/api/*.js`, `src/game.js`, `test/*`
- Integrations agent: `src/sheets.js`, `src/export.js`, `test/sheets.test.js`
- Frontend agent: everything under `public/`
