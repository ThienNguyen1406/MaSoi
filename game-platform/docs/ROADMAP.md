# Implementation Roadmap

## Strategy

Build platform primitives first, then add games one at a time. Timeline is an estimate for one full-time developer using Claude Code, not a delivery guarantee.

## Phase 0 — Repository and architecture baseline (1–2 days)

Deliverables:
- Monorepo.
- Shared TypeScript config, lint and test setup.
- Architecture/ADR review.
- Cloudflare project setup.
- Local Wrangler environment.
- CI baseline.

Exit:
- Clean install/build/test.
- One Worker deployed to staging.
- No secrets committed.

## Phase 1 — Platform foundation (3–5 days)

Deliverables:
- D1 migrations.
- Register/login/guest.
- Session lifecycle.
- User profile.
- Game catalog.
- Room create/list metadata.
- Join ticket.

Exit:
- Registered and guest users can create/discover rooms.
- Auth/ticket tests pass.

## Phase 2 — Realtime infrastructure (4–6 days)

Deliverables:
- GameRoom DO.
- WebSocket connect/auth.
- Join/leave/ready/start.
- Host transfer.
- Public/private state delivery.
- Persistence and recovery.
- Reconnect.
- Chat with rate limits.

Exit:
- Multiple browser clients join one room.
- DO wake/recovery works in deployed staging.
- No private-state leak.

## Phase 3 — Caro and UNO (4–7 days)

Caro validates basic turn-based realtime. UNO validates hidden information and deck randomization.

Exit:
- Complete match flow.
- Rule tests.
- Reconnect and match history.
- Server-authoritative validation.

## Phase 4 — Chess and Ludo (4–7 days)

Chess uses a reviewed rules library. Ludo uses server-generated dice and deterministic movement rules.

Exit:
- Legal moves/edge cases tested.
- Chess clock/reconnect policy.
- Ludo dice/capture rules tested.

## Phase 5 — Werewolf (4–7 days)

Deliverables:
- Phase machine.
- Role configuration.
- Private roles and wolf chat.
- Night actions and voting.
- Timeout/AFK policy.

Exit:
- 6–20 player simulation.
- No role leakage.
- Tie/elimination edge cases covered.

## Phase 6 — Original property-trading game (5–8 days)

Deliverables:
- Original board/assets.
- Movement, purchase, rent, events, bankruptcy.
- Turn/timeout handling.

Exit:
- Rules documented.
- Economy edge cases tested.
- Legal review of branding/assets completed.

## Phase 7 — Launch readiness (4–7 days)

Deliverables:
- Admin dashboard.
- Reports/bans.
- Basic leaderboard.
- Match history UI.
- Rate limits.
- Monitoring/spending alerts.
- Backup/restore test.
- Load/security tests.

Exit:
- No critical/high defects.
- Staging load test meets targets.
- Rollback/incident procedure documented.

## Budget-constrained launch order

1. Authentication/guest.
2. Room/lobby/realtime.
3. Caro.
4. UNO.
5. Match results/history.
6. Admin/moderation.

Add other games after the foundation is stable.
