# Voice chat API

The contract lives in [CONTRACT.md](../CONTRACT.md) ("Voice chat"): endpoints, error codes, realtime message shape. Code: `src/api/voice.js` (routes), `src/voice.js` (rules, runs in the `Room` Durable Object), `src/sfu.js` (Cloudflare Realtime SFU client).

Browser flow:
1. `POST /api/voice/join` → `{connectionId, epoch, canPublish, canSubscribe}`.
2. Publish (if `canPublish`): `RTCPeerConnection` #1, `sendonly` mic transceiver, offer → `POST /api/voice/publish {mid, sdp}` → answer SDP.
3. Listen: `POST /api/voice/sync` → SFU offer + one-time `token` + `tracks[{pid, mid}]`; set it, create answer → `POST /api/voice/answer {token, sdp}`. Repeat `sync` whenever a `{type:'voice'}` message arrives. `reset:true` means discard the receiving connection and build a new one.
4. `POST /api/voice/heartbeat` every 15 s (`pubConnected`, `selfMuted`). 45 s of silence = offline; 90 s more = removed.
5. `POST /api/voice/leave` (also sent with `keepalive` on page hide).

Every call carries `{connectionId, epoch}`; a newer `join` makes older ones fail with 409 `VOICE_STALE_EPOCH`.
