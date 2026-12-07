# Voice chat cost estimate (estimate, not measured)

Cloudflare Realtime SFU is billed on egress (SFU → listeners): per Cloudflare's pricing at the time of writing, 1,000 GB/month free, then $0.05/GB. **Re-check current pricing before relying on this.** Workers/DO/D1 costs of the heartbeat traffic are small: 50 people × 4 heartbeats/min = 200 requests/min, plus about 400 storage writes per full 50-person setup.

Assumption: Opus voice about 32 kbps per stream (about 14 MB/hour per stream). Not measured.

| Scenario | Per hour | Per month at 3 h/day, 30 days |
|---|---|---|
| 50 listeners, 2 people talking at once | 50 × 2 × 14 MB = 1.4 GB | 126 GB |
| 50 listeners, 5 talking | 3.5 GB | 315 GB |
| Worst case: all 49 hear 49 open mics | about 34 GB | about 3,100 GB, roughly $105 over the free tier |

Note: muted mics (`track.enabled=false`) may still send silence packets; whether the SFU counts them is unverified, so the worst case may be the real figure unless that is checked.
