# Product Requirements Document (PRD)

## 1. Product overview

Build a browser-based multiplayer game platform where registered users and guests can discover games, create or join rooms, invite friends, play synchronously, view results and compete on rankings.

The platform core must support adding 10–20 games without rebuilding authentication, rooms, realtime transport, chat, history, moderation and administration for each game.

## 2. Goals

- One account and identity system across all games.
- Fast room creation and joining by code/link.
- Stable realtime play with reconnect support.
- Server-authoritative rules to reduce cheating.
- Private information visible only to authorized players.
- Persistent match results and statistics.
- Modular game engine contract.
- MVP operates without a traditional VPS.

## 3. Target users

- Casual players.
- Friends using private rooms.
- Guests who do not want to register.
- Community hosts organizing social deduction games.
- Administrators and moderators.

## 4. Initial games

| Game | Target players | Initial scope |
|---|---:|---|
| UNO | 2–4 | Standard turn order, colors, numbers and action cards |
| Ludo | 2–4 | Dice, home entry, movement, safe squares, captures, exact finish |
| Cờ tỷ phú | 2–6 | Original property-trading game, staged feature set |
| Ma sói | 6–20 | Lobby, role assignment, night/day, voting, elimination, win check |
| Cờ vua | 2 | Legal moves, clocks, checkmate, stalemate, resign/draw |
| Caro | 2 | Configurable board and win rule; default 15x15 |

Player counts and optional rules must be configurable and validated by the server.

## 5. Account modes

### Registered account
- Register, login, logout and refresh session.
- Profile and avatar.
- Match history and statistics.
- Friends, blocks and reports.

### Guest account
- Server-issued opaque guest identity.
- Can join public/private rooms according to room policy.
- Identity persists on the same browser/device using a secure session.
- Can link to a registered account.
- Linking must be idempotent and must not overwrite protected account data.
- Guest limitations may include no ranked play and shorter history retention.

## 6. Core journeys

### Create room
1. Select a game.
2. Choose public/private, capacity and settings.
3. API creates room metadata and allocates room ID.
4. Client connects to the corresponding GameRoom DO.
5. Host invites others by code/link.
6. Players join, ready and host starts when valid.

### Join room
1. Enter code or open invitation.
2. API checks visibility, status, capacity and bans.
3. Client obtains a short-lived room join ticket.
4. Client opens WebSocket.
5. DO validates ticket and membership.
6. DO sends authorized state.

### Play
- Client sends intent/action, never authoritative resulting state.
- DO validates identity, turn, phase, payload and rules.
- DO applies action, increments state version and broadcasts filtered state.
- DO persists recovery state and important events.

### Finish
- DO calculates outcome.
- Result is written idempotently to D1.
- Statistics/rankings update safely.
- Players receive result and can rematch or return to lobby.

## 7. Scope priorities

### P0 — MVP required
- Register/login/guest.
- Basic profile.
- Game catalog.
- Public/private rooms.
- Join by code.
- Host, ready, start, leave.
- WebSocket realtime.
- Reconnect and recovery.
- Server-side rule validation.
- UNO and Caro first.
- Match result and history.
- Basic admin reports/bans.
- Monitoring and spending alerts.

### P1
- Ludo and Chess.
- Friends and invitations.
- Chat moderation/mute.
- Basic leaderboard.
- Ma sói.
- Cờ tỷ phú.
- Spectator and rematch where safe.

### P2
- Matchmaking.
- Seasonal rankings.
- Achievements.
- Advanced moderation.
- Additional games and localization.

## 8. Non-functional requirements

- Server-authoritative game state.
- All actions authenticated and authorized.
- Reconnect must not duplicate actions.
- Match completion idempotent.
- Every state update has monotonically increasing version.
- No secret state in public payloads, logs or analytics.
- UI handles network loss, room closure, timeout and stale state.
- API/game actions rate-limited.
- Responsive desktop/mobile browser UI.

## 9. Success metrics

- Room creation/join success.
- WebSocket disconnect/reconnect rate.
- Match completion rate.
- Invalid action rate.
- p50/p95 action-to-broadcast latency.
- Cost per active player-hour.
- Recovery failure rate.
- Report resolution time.

## 10. Out of scope for MVP

- Native mobile apps.
- Voice/video calls.
- Real-money wagering or cash prizes.
- User-created arbitrary game scripts.
- AI gameplay features.
- Large-scale global matchmaking.
