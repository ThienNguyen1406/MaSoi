# Testing and Quality Gates

## 1. Test layers

### Unit tests
- Game engine transitions.
- Rule validation.
- Public/private state projection.
- Auth token and ticket validation.
- D1 repository mapping.
- Idempotency and result calculation.

### Integration tests
- Worker routes with D1.
- DO room lifecycle.
- WebSocket join/reconnect.
- DO recovery after restart/hibernation.
- Match result commit/retry.
- Guest linking.
- Room capacity and host transfer.

### End-to-end tests
- Register/login.
- Guest joins room.
- Create private room and join by code.
- Ready/start/play/finish.
- Reconnect after network loss.
- Match history and leaderboard.
- Admin report and ban.

### Load tests
Simulate:
- 2-player chess/Caro.
- 4-player UNO/Ludo.
- 6–20 player Werewolf.
- Multiple rooms concurrently.
- Bursty actions/chat.
- Disconnect/reconnect storms.

Measure in deployed staging. Do not infer capacity from a single synthetic benchmark.

## 2. Required test cases

- Unauthorized user cannot join private room.
- Full room rejects additional player.
- Duplicate join does not create duplicate seat.
- Client cannot act for another player.
- Client cannot act out of turn.
- Invalid payload does not mutate state.
- Duplicate request ID does not apply action twice.
- Reconnect returns correct public/private state.
- Private role/card data never reaches other clients.
- DO restart restores valid state or closes room safely.
- Match result retry does not duplicate match/statistics.
- Host departure follows deterministic policy.
- Timer expires correctly after DO wake.
- Banned user cannot reconnect.

## 3. Quality gates

A game is not complete until:
- Rules are documented/versioned.
- Unit tests cover normal, edge and malicious cases.
- Two or more independent clients can play.
- Reconnect is tested.
- Server validates every action.
- Public/private payloads reviewed.
- Match result/history works.
- No critical/high security issue remains.
- Performance measured at target room size.

## 4. Suggested tools

- Vitest for TypeScript unit/integration tests.
- Playwright for browser E2E.
- Cloudflare/Wrangler testing utilities for Workers and DO.
- k6 or equivalent WebSocket-capable load tool after protocol compatibility check.
- TypeScript strict mode and ESLint.
