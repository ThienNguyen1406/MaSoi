# Voice chat test report

Date: 2026-12-07. Everything below was run on a dev machine against **fake ports**. Real Cloudflare SFU, real browsers and real audio were **not** tested (no SFU credentials were available).

## Run and passing
- `npm test`: 89/89 pass. Voice-related: `test/sfu.test.js` (22, SFU client against a mocked `fetch`), `test/voice.test.js` (19, rules with fake store/SFU/roster/clock), `test/voice-api.test.js` (3), `test/voicelist.test.js` (3).
- Covered: eligibility from roster, 50-person cap (51st rejected before any SFU call), reconnect replaces old connection and stale epochs are refused, publish request shape, dead players listen-only, server-chosen subscriptions, single-use answer token and lease expiry, SFU failure mapping, forced close on death exactly once, heartbeat expiry and grace, roster removal, cleanup retry with backoff, restart recovery, voice disabled without credentials, API identity and field filtering.
- `wrangler deploy --dry-run` bundles; migration 0011 applied to the local D1.
- Browser: the panel mounts and is styled on the player page; unauthenticated `/api/voice` returns 401.

## Load model (`node test/voice-load.mjs`, fake SFU, service logic only)
| N | max tracks per subscribe | SFU calls (create/new/close/reneg) | all N subscribe | stored state |
|---|---|---|---|---|
| 5 | 4 | 10/10/5/5 | 2 ms | 2.4 KB |
| 10 | 9 | 20/20/13/10 | 4 ms | 5.6 KB |
| 20 | 19 | 40/40/26/20 | 18 ms | 15.9 KB |
| 30 | 29 | 60/60/40/30 | 67 ms | 29.9 KB |
| 50 | 49 | 100/100/66/50 | 224 ms | 72.4 KB |

A death storm (a third of players die at once) closes each dead mic once and every listener drops them on its next sync. This measures our code, not Cloudflare latency, bandwidth or phone CPU.

## NOT tested
- Two real browsers hearing each other; time to first audio; autoplay on iOS Safari.
- Real SFU behaviour: HTTP 406 overlap, 30 s empty-track garbage collection while muted (`track.enabled=false`), SDP size with 49 tracks, session cleanup (no delete API found).
- Phone CPU/battery decoding up to 49 streams; background-tab heartbeat throttling.
- Real load with 5/10/20/30/50 actual clients.

## Known limits and risks
- Stored voice state is one Durable Object key; 72 KB at 50 people, and a single value is limited to 128 KiB. Keep an eye on `cleanup` growth if the SFU is down for long.
- 49 simultaneous speakers means each listener receives 49 audio streams: heavy for phones. Not capacity-tested.
- GM and assistant GM share the `gm` socket tag and each have their own voice identity.

## Release blockers
1. A real 2-browser test with a dev SFU app.
2. A staged real-client test up to 50 (or a decision on a lower cap).
3. Mute-vs-GC check on the SFU.
