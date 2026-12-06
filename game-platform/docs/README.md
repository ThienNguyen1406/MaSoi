# Game Platform — Specification Pack

**Stack:** Next.js + TypeScript + Cloudflare Workers + Durable Objects + D1 + R2  
**Realtime:** WebSocket via Durable Objects  
**Games:** UNO, Ludo, Cờ tỷ phú (original property-trading game), Ma sói, Cờ vua, Caro  
**Deployment:** Cloudflare-first, no VPS in MVP

## Documents

1. `PRD.md` — product requirements and scope.
2. `ARCHITECTURE.md` — architecture, boundaries and data flow.
3. `DATABASE.md` — D1 schema and persistence rules.
4. `API_SPEC.md` — REST and WebSocket contracts.
5. `GAME_CONTRACTS.md` — game engine interfaces and rules.
6. `SECURITY.md` — security, privacy and moderation.
7. `DEPLOYMENT.md` — local development and deployment.
8. `TESTING.md` — test strategy and quality gates.
9. `ROADMAP.md` — implementation phases.
10. `SOURCE_AUDIT.md` — third-party source/license audit.
11. `CLAUDE.md` — Claude Code project instructions.

## Non-negotiable rules

- D1 stores durable platform data; it is not the realtime state synchronization mechanism.
- One Durable Object coordinates one active game room.
- DO memory is ephemeral. Persist enough state in DO SQLite storage to recover after eviction/restart.
- Game rules, dice, shuffle, role assignment and outcomes are server-authoritative.
- Never broadcast private cards, roles or hidden actions to unauthorized clients.
- Use idempotency for retryable writes and match completion.
- Do not add VPS, ASP.NET Core, Colyseus, PostgreSQL or Redis to MVP without an approved architecture decision.
- Verify current Cloudflare quotas, pricing, framework compatibility and runtime limits before production.

## Legal note

The Cờ tỷ phú game must use original branding, board design, artwork, text and assets. Do not copy Monopoly trademarks, board artwork, card text or proprietary assets. Review licenses for all reused code, packages, fonts, icons and assets.
