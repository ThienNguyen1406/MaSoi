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

- Establish D1 export/backup schedule.
- Test restore into separate database.
- Define RPO/RTO.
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
