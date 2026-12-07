# Development and Deployment

## 1. Environments

Maintain:
- local
- staging
- production

Each environment has separate D1 database, DO bindings/namespaces, R2 bucket, secrets and domain.

## 2. Local development

Recommended:
- Node.js LTS supported by current Next.js/Cloudflare tooling.
- pnpm or npm workspaces.
- Wrangler CLI.
- TypeScript.
- Vitest.
- Playwright.
- GitHub Actions.

Use Wrangler local mode for Workers, D1 and DO simulation. Local simulation is not a substitute for deployed staging tests.

## 3. Deployment units

Deploy separately:
1. Web Worker / Next.js app.
2. API Worker.
3. Realtime Worker with GameRoom Durable Object.
4. D1 migrations.
5. R2 bucket configuration.

Separate units simplify rollback and ownership. Avoid unnecessary Worker-to-Worker hops on hot paths.

## 4. Configuration

Use current recommended Wrangler configuration format. Bind:
- D1 database.
- R2 bucket.
- Durable Object namespace.
- Cron triggers if needed.

Secrets include token signing key/private key and any third-party provider credentials. Use Cloudflare secret management, not committed config files.

## 5. Migrations and release pipeline

1. Format/lint/typecheck.
2. Unit tests.
3. Validate migrations against local D1.
4. Deploy staging.
5. Run smoke/integration tests.
6. Apply production migrations.
7. Deploy compatible Worker code.
8. Verify health endpoints and key journeys.

Use expand-and-contract migrations for compatibility across versions.

## 6. CI/CD

Pull request:
- format/lint
- typecheck
- unit tests
- game engine tests
- migration validation
- dependency/secret scan
- build

Main branch:
- deploy staging
- smoke tests
- manual approval for production
- deploy production
- post-deploy verification

## 7. Domain and networking

- Cloudflare DNS.
- HTTPS and WSS.
- Restrict CORS to expected origins.
- Set security headers.
- Cache only public immutable assets and safe GET responses.
- Never publicly cache personalized/private room responses.

## 8. Monitoring

Track:
- Worker requests/errors/CPU time.
- DO requests/duration.
- Active WebSocket connections.
- Room count and average players per room.
- Reconnect success.
- Action latency p50/p95.
- D1 rows read/written and DB size.
- R2 storage/operations.
- Match result commit failures.
- Spending and quota usage.

## 9. Backup and recovery

Run these from `game-platform/` (the `-c` paths are relative to it). Two layers, both tested 2026-12-07 (export of prod imported into a throwaway local D1, row counts matched):

1. **D1 Time Travel** (automatic, no setup): point-in-time restore of `game_platform` for the last 7 days on Workers Free, 30 days on Workers Paid. Use it for bad migrations or accidental deletes. A restore overwrites the live database in place, so export first.
   ```
   npx wrangler d1 time-travel info game_platform -c apps/server/wrangler.jsonc                      # current bookmark
   npx wrangler d1 time-travel restore game_platform --timestamp=2026-12-07T08:00:00Z -c apps/server/wrangler.jsonc
   ```
2. **SQL export** before every risky change (migration, bulk admin edit) and about once a week, kept outside Cloudflare. `backups/` is gitignored: the file holds password hashes and emails, never commit or share it.
   ```
   npx wrangler d1 export game_platform --remote --output backups/game_platform-2026-12-07.sql -c apps/server/wrangler.jsonc
   ```
   Test a restore without touching prod (from `apps/server/`): `npx wrangler d1 execute game_platform --local --persist-to <empty dir> --file <backup.sql> -y`, then compare `SELECT COUNT(*)` on users and matches with `--remote`.

- RPO: one week for an export alone, minutes with Time Travel. RTO: under 15 minutes (one restore command, then redeploy is not needed).
- DO active state must be recoverable from its storage; D1 backup alone does not restore live matches.
- Decide whether unfinished matches resume, pause or forfeit after unrecoverable corruption.

## 10. Pre-launch validation

Cloudflare features, framework adapters, plan limits and pricing change. Before production:
- Verify Next.js adapter/deployment status.
- Verify DO WebSocket hibernation behavior.
- Verify D1 limits and SQL compatibility.
- Verify DO storage limits/pricing.
- Verify bindings and migration commands.
- Run deployed staging load test.
