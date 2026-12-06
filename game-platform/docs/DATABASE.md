# Database Design — Cloudflare D1

## 1. Conventions

- D1 uses SQLite semantics. Test migrations against supported D1 behavior.
- IDs: UUIDv7 or cryptographically random opaque IDs generated server-side.
- Timestamps: integer epoch milliseconds in UTC.
- Booleans: INTEGER 0/1.
- JSON: TEXT with runtime schema validation.
- Add indexes for real query patterns.
- Use prepared statements; never concatenate untrusted SQL.
- Verify foreign-key enforcement and supported syntax in D1.

## 2. Logical schema

This is a logical design, not a final migration. Confirm SQLite/D1 syntax before applying.

### users
- `id TEXT PRIMARY KEY`
- `username TEXT NOT NULL UNIQUE`
- `email TEXT UNIQUE NULL`
- `password_hash TEXT NULL`
- `account_type TEXT NOT NULL` — REGISTERED/GUEST
- `status TEXT NOT NULL DEFAULT 'ACTIVE'`
- `created_at INTEGER NOT NULL`
- `updated_at INTEGER NOT NULL`
- `deleted_at INTEGER NULL`

### user_profiles
- `user_id TEXT PRIMARY KEY REFERENCES users(id)`
- `display_name TEXT NOT NULL`
- `avatar_key TEXT NULL`
- `bio TEXT NULL`
- `locale TEXT NOT NULL DEFAULT 'vi'`
- `created_at INTEGER NOT NULL`
- `updated_at INTEGER NOT NULL`

### user_sessions
- `id TEXT PRIMARY KEY`
- `user_id TEXT NOT NULL REFERENCES users(id)`
- `refresh_token_hash TEXT NOT NULL UNIQUE`
- `expires_at INTEGER NOT NULL`
- `revoked_at INTEGER NULL`
- `created_at INTEGER NOT NULL`
- `last_used_at INTEGER NULL`
- `user_agent_hash TEXT NULL`

### guest_accounts
- `user_id TEXT PRIMARY KEY REFERENCES users(id)`
- `guest_expires_at INTEGER NOT NULL`
- `linked_at INTEGER NULL`
- `created_at INTEGER NOT NULL`

### games
- `code TEXT PRIMARY KEY`
- `name TEXT NOT NULL`
- `description TEXT NULL`
- `min_players INTEGER NOT NULL`
- `max_players INTEGER NOT NULL`
- `enabled INTEGER NOT NULL DEFAULT 1`
- `rules_version TEXT NOT NULL`
- `created_at INTEGER NOT NULL`
- `updated_at INTEGER NOT NULL`

### game_rooms
- `id TEXT PRIMARY KEY`
- `code TEXT NOT NULL UNIQUE`
- `game_code TEXT NOT NULL REFERENCES games(code)`
- `host_user_id TEXT NOT NULL REFERENCES users(id)`
- `visibility TEXT NOT NULL` — PUBLIC/PRIVATE
- `status TEXT NOT NULL`
- `max_players INTEGER NOT NULL`
- `settings_json TEXT NOT NULL`
- `do_name TEXT NOT NULL`
- `created_at INTEGER NOT NULL`
- `updated_at INTEGER NOT NULL`
- `expires_at INTEGER NULL`

### room_players
- `room_id TEXT NOT NULL REFERENCES game_rooms(id)`
- `user_id TEXT NOT NULL REFERENCES users(id)`
- `seat_no INTEGER NULL`
- `status TEXT NOT NULL`
- `is_ready INTEGER NOT NULL DEFAULT 0`
- `joined_at INTEGER NOT NULL`
- `left_at INTEGER NULL`
- `PRIMARY KEY (room_id, user_id)`
- `UNIQUE (room_id, seat_no)`

### matches
- `id TEXT PRIMARY KEY`
- `room_id TEXT NOT NULL`
- `game_code TEXT NOT NULL REFERENCES games(code)`
- `status TEXT NOT NULL`
- `rules_version TEXT NOT NULL`
- `started_at INTEGER NULL`
- `finished_at INTEGER NULL`
- `winner_user_id TEXT NULL`
- `result_json TEXT NULL`
- `result_id TEXT NOT NULL UNIQUE`
- `created_at INTEGER NOT NULL`

### match_players
- `match_id TEXT NOT NULL REFERENCES matches(id)`
- `user_id TEXT NOT NULL REFERENCES users(id)`
- `seat_no INTEGER NOT NULL`
- `outcome TEXT NULL`
- `score INTEGER NULL`
- `rating_before INTEGER NULL`
- `rating_after INTEGER NULL`
- `PRIMARY KEY (match_id, user_id)`

### match_events
- `id TEXT PRIMARY KEY`
- `match_id TEXT NOT NULL REFERENCES matches(id)`
- `sequence_no INTEGER NOT NULL`
- `event_type TEXT NOT NULL`
- `public_payload_json TEXT NOT NULL`
- `created_at INTEGER NOT NULL`
- `UNIQUE (match_id, sequence_no)`

Do not store private payloads in public event records. Keep secret state in DO storage.

### user_statistics
- `user_id TEXT NOT NULL REFERENCES users(id)`
- `game_code TEXT NOT NULL REFERENCES games(code)`
- `games_played INTEGER NOT NULL DEFAULT 0`
- `wins INTEGER NOT NULL DEFAULT 0`
- `losses INTEGER NOT NULL DEFAULT 0`
- `draws INTEGER NOT NULL DEFAULT 0`
- `rating INTEGER NULL`
- `updated_at INTEGER NOT NULL`
- `PRIMARY KEY (user_id, game_code)`

### friendships
- `requester_id TEXT NOT NULL REFERENCES users(id)`
- `addressee_id TEXT NOT NULL REFERENCES users(id)`
- `status TEXT NOT NULL`
- `created_at INTEGER NOT NULL`
- `updated_at INTEGER NOT NULL`
- `PRIMARY KEY (requester_id, addressee_id)`
- `CHECK (requester_id <> addressee_id)`

### blocks
- `blocker_id TEXT NOT NULL REFERENCES users(id)`
- `blocked_id TEXT NOT NULL REFERENCES users(id)`
- `created_at INTEGER NOT NULL`
- `PRIMARY KEY (blocker_id, blocked_id)`

### chat_messages
- `id TEXT PRIMARY KEY`
- `room_id TEXT NOT NULL`
- `sender_user_id TEXT NOT NULL REFERENCES users(id)`
- `body TEXT NOT NULL`
- `created_at INTEGER NOT NULL`
- `deleted_at INTEGER NULL`

Persist chat only if history/moderation requires it. Apply retention and size limits.

### reports
- `id TEXT PRIMARY KEY`
- `reporter_user_id TEXT NOT NULL REFERENCES users(id)`
- `target_user_id TEXT NULL REFERENCES users(id)`
- `room_id TEXT NULL`
- `category TEXT NOT NULL`
- `description TEXT NULL`
- `status TEXT NOT NULL`
- `created_at INTEGER NOT NULL`
- `resolved_at INTEGER NULL`
- `resolver_user_id TEXT NULL`

### user_bans
- `id TEXT PRIMARY KEY`
- `user_id TEXT NOT NULL REFERENCES users(id)`
- `reason TEXT NOT NULL`
- `starts_at INTEGER NOT NULL`
- `ends_at INTEGER NULL`
- `created_by TEXT NOT NULL`
- `created_at INTEGER NOT NULL`

### audit_logs
- `id TEXT PRIMARY KEY`
- `actor_user_id TEXT NULL`
- `action TEXT NOT NULL`
- `target_type TEXT NOT NULL`
- `target_id TEXT NULL`
- `metadata_json TEXT NULL`
- `created_at INTEGER NOT NULL`

## 3. Indexes

- Unique `users(email)` where email is not null.
- `game_rooms(status, visibility, game_code, created_at)`.
- Unique `game_rooms(code)`.
- `room_players(user_id, status)`.
- `matches(game_code, finished_at)`.
- `matches(room_id, created_at)`.
- `match_players(user_id, match_id)`.
- Unique `match_events(match_id, sequence_no)`.
- `chat_messages(room_id, created_at)`.
- `reports(status, created_at)`.
- `user_bans(user_id, starts_at, ends_at)`.

## 4. Query rules

- Paginate using stable cursor/keyset pagination where possible.
- Never return unbounded history or chat.
- Avoid N+1 queries.
- Batch related writes where supported.
- Keep transactions short.
- Use `EXPLAIN QUERY PLAN` on hot queries.
- Monitor rows read/written, DB size and query latency.
- Validate input and use prepared statements.

## 5. D1 vs DO storage

D1: accounts, profiles, friendships, room directory/metadata, match summaries/results, stats, moderation.

DO SQLite: active room state, current game state, seats, reconnect data, event sequence, idempotency and timer deadlines.

## 6. Retention proposal

Subject to product/legal review:
- Guest accounts: expire after 30–90 days inactive.
- Chat: retain 30–90 days.
- Detailed events: retain 30–180 days.
- Match summaries: retain longer.
- Audit/moderation: retain per security/legal requirements.
- Provide account deletion/export and anonymize retained records where appropriate.

## 7. Migration rules

- Ordered, uniquely named migrations.
- Never edit an applied migration in shared environments.
- Test empty DB and representative existing data.
- Document rollback or forward-fix strategy.
- Back up/export important production data before destructive changes.
