# Voice chat deployment

Voice is **off** until configured, and the rest of the app is unaffected.

1. Cloudflare dashboard → Realtime → SFU → create an app (make a separate one for dev and prod). Note its App ID and App Secret.
2. Prod: `npx wrangler secret put REALTIME_SFU_APP_SECRET`; set `REALTIME_SFU_APP_ID` (a var in `wrangler.toml` `[vars]`, or a secret). Dev: put both in `.dev.vars`.
3. `npm run db:migrate:remote` (adds `voice_events`, migration 0011).
4. `npm run deploy` (worker `wolf-ghost` only; never `--name ma-soi`).
5. Optional var `VOICE_HEARTBEAT_TIMEOUT_MS` (default 45000).

Rollback: remove the two SFU settings; every voice call then returns 503 `VOICE_DISABLED` and the panel just shows that error on Join. The `voice_events` table can stay.

Operations: voice state lives in the `Room` Durable Object storage under one key (`voice`). To force everyone out, redeploy with voice unset, or end the game (the roster empties and everyone is dropped).
