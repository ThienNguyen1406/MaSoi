# API and Realtime Contract

## 1. Conventions

Base path: `/api/v1`

- JSON request/response.
- UTC timestamps.
- Stable error envelope.
- Request ID on every request.
- Authentication required unless endpoint is explicitly public.
- Validate payload size/schema.
- Rate limit by IP, account and endpoint.
- Use idempotency keys for retryable creation/finalization.

### Error envelope

```json
{
  "error": {
    "code": "ROOM_FULL",
    "message": "Room is full",
    "requestId": "req_...",
    "details": {}
  }
}
```

## 2. Authentication

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/register` | No | Create account |
| POST | `/auth/login` | No | Login |
| POST | `/auth/guest` | No | Create guest |
| POST | `/auth/refresh` | Refresh session | Rotate session |
| POST | `/auth/logout` | Yes | Revoke session |
| POST | `/auth/link-guest` | Guest + account proof | Link guest progress |
| GET | `/users/me` | Yes | Current user |

Never expose password hashes or refresh token hashes. Use a vetted password-hashing implementation compatible with Workers runtime; do not invent custom hashing.

## 3. Games and rooms

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/games` | Enabled game catalog |
| GET | `/games/:gameCode` | Game metadata/rules version |
| POST | `/rooms` | Create room |
| GET | `/rooms` | Search public rooms |
| GET | `/rooms/:roomId` | Room metadata |
| POST | `/rooms/:roomId/join-ticket` | Issue short-lived WebSocket ticket |
| POST | `/rooms/:roomId/leave` | Leave room |
| PATCH | `/rooms/:roomId/settings` | Host updates settings |
| POST | `/rooms/:roomId/invite` | Create invitation |

Room creation example:

```json
{
  "gameCode": "uno",
  "visibility": "PRIVATE",
  "maxPlayers": 4,
  "settings": {
    "ruleset": "classic"
  }
}
```

Response includes `roomId`, `roomCode`, `status` and authorized connection bootstrap data. Do not expose DO internal IDs as a security secret.

## 4. Join ticket

Short-lived room-bound ticket claims:
- subject user ID
- room ID
- expiration
- nonce/jti
- allowed role
- audience
- issuer

DO validates signature, expiry, audience, room binding and replay policy. Do not accept player ID from WebSocket payload as identity.

## 5. WebSocket protocol

Client obtains a join ticket over authenticated HTTPS, then opens WebSocket to room route. Ticket must be short-lived. Never log ticket values or put refresh tokens in URLs.

Envelope:

```json
{
  "v": 1,
  "requestId": "req_123",
  "type": "game.action",
  "payload": {},
  "clientStateVersion": 42
}
```

Client-to-server:
- `room.ready`
- `room.start`
- `room.leave`
- `game.action`
- `chat.send`

Server-to-client:
- `room.snapshot`
- `room.player_joined`
- `room.player_left`
- `room.updated`
- `game.public_state`
- `game.private_state`
- `game.action_accepted`
- `game.action_rejected`
- `game.error`
- `match.finished`
- `room.closed`

Every state update includes room/match ID, state version, event sequence and server time. Public/private projections are sent separately.

## 6. Action processing

1. Resolve player from authenticated socket context.
2. Validate message schema and payload size.
3. Check rate limit.
4. Check room status and membership.
5. Check request idempotency.
6. Check expected state version if required.
7. Validate phase, turn and game rule.
8. Apply action.
9. Persist recoverable state/event.
10. Increment state version.
11. Broadcast public and recipient-specific private projections.
12. Acknowledge request.

Client never sends resulting game state, dice result, shuffled deck, winner or role assignment as authoritative data.

## 7. Social/history APIs

- `GET /users/:id/profile`
- `GET /users/:id/statistics`
- `GET /matches/history`
- `GET /matches/:matchId`
- `GET /leaderboard?gameCode=...`
- `POST /friends/requests`
- `POST /friends/:id/accept`
- `DELETE /friends/:id`
- `POST /blocks/:userId`
- `POST /reports`

Enforce visibility and ownership.

## 8. Admin APIs

- `GET /admin/reports`
- `PATCH /admin/reports/:id`
- `POST /admin/users/:id/ban`
- `POST /admin/users/:id/unban`
- `PATCH /admin/games/:gameCode`
- `GET /admin/metrics/summary`
- `GET /admin/games` → `{ items }`, every game including hidden ones (`enabled` 0/1)
- `GET /admin/users?q=&cursor=` → `{ items, nextCursor }`, 50 per page, newest first; `q` (1–30 chars) matches username or display name; each item has `banned`
- `GET /admin/rooms` → `{ items }`, up to 100 newest WAITING (not expired) or PLAYING rooms
- `GET /admin/matches?cursor=` → `{ items, nextCursor }`, 50 per page, newest first, with `winnerName` and `playerCount`

- `POST /admin/users/:id/password-reset` → `{ link, emailed, email, expiresAt }`. REGISTERED users only. Makes a one-use link valid for 24 h (older links stop working) and mails it when the user has an email and mail is configured. The admin can also copy the link and send it by hand. Audited as `user.password_reset`.

Password reset (public):
- `POST /auth/forgot-password { login }` (username or email, IP limit 5/min) → always `{ ok: true }`, whether or not the account exists. A REGISTERED account with an email gets a mail with a 30-minute link, at most 3 per hour.
- `POST /auth/reset-password { token, password }` → `{ ok: true }`, or 400 `RESET_LINK_INVALID`. The token is used up, the password changes and every session is signed out.
- Links are `<first ALLOWED_ORIGINS entry>/reset-password/#token=…`. The token sits in the fragment, so it never reaches server logs. D1 table `password_resets` stores only its HMAC.
- Mail goes through Resend (`RESEND_API_KEY` secret, `MAIL_FROM` var). Without the key nothing is sent.
- `POST /auth/link-guest` also takes an optional `email`.

- `DELETE /admin/users/:id/avatar`: removes a user's avatar (audited as `user.avatar_remove`).
- `DELETE /admin/users/:id`: soft-delete a user (sets `deleted_at`, revokes sessions). Cannot delete self or another `ADMIN`. Audited as `user.delete`.
- `POST /admin/purge-guests` body `{ expiredOnly?: boolean }` (default `true`): bulk soft-delete guest accounts; `expiredOnly` uses `guest_accounts.guest_expires_at`. Returns `{ ok, count }`. Audited as `users.purge_guests`.
- `GET /features` → `{ guestEnabled }` (`GUEST_ENABLED` worker var, `"0"` = off).

Own profile (UI `/profile/`):
- `GET /users/me/profile` → `{ profile: { id, username, email, accountType, role, displayName, avatarKey, bio } }`
- `PATCH /users/me/profile { displayName?, bio?, email?, currentPassword? }`. A changed email needs `currentPassword` (403 `WRONG_PASSWORD`) and only works for REGISTERED accounts. `email: ''` removes the email and `bio: ''` clears the bio. A taken email gives 409 `EMAIL_TAKEN`.
- `POST /users/me/password { currentPassword, newPassword }`: signs out every other session and cancels pending reset links.
- `POST /users/me/avatar`: the body is raw image bytes, at most 512 KB, at most 10 uploads per hour. PNG, JPEG and WebP are recognised by their magic bytes; anything else gives 415 `BAD_IMAGE`. Files go to D1 table `avatar_images` under key `<userId>/<random>` (R2 is not enabled on the account), and the previous file is deleted in the same batch. The web client crops to 256 px WebP first.
- `DELETE /users/me/avatar`
- `GET /avatars/:userId/:file`: public, `immutable` cache (a new upload gets a new key), `content-security-policy: default-src 'none'; sandbox`.
- `/users/me` and the session user now include `avatarKey`.

The dashboard UI is under `/admin/` in `apps/web` — one static page per section (`/admin/`, `/admin/games/`, `/admin/users/`, `/admin/rooms/`, `/admin/matches/`, `/admin/reports/`). Link in the header for ADMIN users only. Old `#hash` URLs redirect once to the matching path.

Require admin role and audit every mutation. Never trust a role sent by client.

## 9. Versioning

- `v` in WebSocket envelope is protocol version.
- Game rules have independent `rulesVersion`.
- Reject incompatible clients with structured error.
- Keep backward compatibility for supported client versions where practical.
