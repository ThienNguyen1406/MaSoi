# Claude Code Project Instructions

## Role

Act as a senior full-stack TypeScript engineer and Cloudflare platform architect. Implement this repository according to `/docs` and this file. Prefer small, reviewable changes over broad rewrites.

## Source of truth

Read:
1. `README.md`
2. `PRD.md`
3. `ARCHITECTURE.md`
4. `DATABASE.md`
5. `API_SPEC.md`
6. `GAME_CONTRACTS.md`
7. `SECURITY.md`
8. `TESTING.md`
9. `DEPLOYMENT.md`
10. `ROADMAP.md`

If requirements conflict, stop and report the conflict. Do not silently invent product rules.

## Hard constraints

- TypeScript-first.
- Next.js frontend.
- Cloudflare Workers for HTTP API.
- Durable Objects for realtime rooms.
- D1 for platform relational data.
- R2 for object assets.
- No VPS, ASP.NET Core, Colyseus, PostgreSQL or Redis in MVP unless an approved ADR changes architecture.
- Server-authoritative games.
- One GameRoom DO per active room.
- Persist DO recovery state; never rely on RAM alone.
- Separate public/private state.
- Never trust client-supplied identity, role, dice, shuffle, winner or resulting state.
- No secrets in source, logs, URLs or client bundles.
- No unlicensed code/assets.

## Workflow for every task

1. Inspect relevant existing files before editing.
2. State intended scope and files to change.
3. Identify assumptions and risks.
4. Implement the smallest coherent change.
5. Add/update tests.
6. Run format, lint, typecheck, tests and build relevant to the change.
7. Report exact commands and outcomes.
8. Summarize changed files and remaining risks.
9. Never claim tests passed unless actually run.

## Agent boundaries

- Architect: ADRs, contracts, schema, cross-cutting design.
- Frontend: Next.js UI/client state; no game authority.
- API: Workers routes, auth, D1 repositories.
- Realtime: Durable Objects, WebSocket, recovery/reconnect.
- Game: one engine at a time.
- QA: tests, abuse cases, load and regression.
- One integration owner merges cross-cutting changes.

Do not have multiple agents edit the same files concurrently. Assign explicit file ownership.

## Coding rules

- TypeScript strict mode.
- Runtime-validate untrusted input (e.g. Zod or vetted alternative).
- Use explicit domain errors.
- Keep route handlers thin.
- Keep game engines independent from Cloudflare bindings.
- Use adapters for D1 and DO storage.
- Avoid global mutable state.
- Use stable IDs and idempotency.
- Use prepared SQL statements.
- Add indexes for query patterns.
- Avoid unbounded reads/writes.
- Keep payloads small.
- Structured logs with request/room/match IDs; never secrets/private state.
- Pin and review dependencies.

## Cloudflare cautions

- Verify Workers runtime support for every package.
- Verify current Next.js adapter/deployment compatibility; do not assume beta tooling is production-ready.
- Use DO WebSocket Hibernation API where appropriate.
- Use alarms and persisted deadlines for timers.
- Test DO restart/wake recovery.
- Check D1 SQLite compatibility and migration syntax.
- Monitor usage and spending.
- Do not assume DO SQLite and D1 share an atomic transaction.

## Definition of done

- Acceptance criteria met.
- Tests added and run.
- Typecheck/lint/build pass for touched projects.
- Security implications reviewed.
- Docs/contracts updated if behavior changed.
- Known limitations listed.
