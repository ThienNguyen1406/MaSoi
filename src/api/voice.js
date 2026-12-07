// Voice chat REST API. Thin: identity comes from the verified cookie, all rules live in src/voice.js (inside the Room DO).
// SDP travels only here, never over the WebSocket. Realtime `{type:'voice'}` messages carry metadata only.
import { fail } from '../game.js';

// The caller's voice identity, derived server-side only.
export function voiceWho(auth) {
  if (auth?.r === 'gm') return 'gm';
  if (auth?.r === 'assist') return 'assist';
  if (auth?.r === 'player') return `p:${auth.player.id}`;
  return null;
}

const str = (v, max) => (typeof v === 'string' && v.length <= max ? v : undefined);

// Only known fields reach the room; each is type-checked here, size-checked again in the service.
export function voiceArgs(op, b) {
  const base = { connectionId: str(b.connectionId, 100), epoch: Number.isInteger(b.epoch) ? b.epoch : undefined };
  if (op === 'publish') return { ...base, mid: str(b.mid, 16), sdp: str(b.sdp, 131072) };
  if (op === 'answer') return { ...base, token: str(b.token, 100), sdp: str(b.sdp, 131072) };
  if (op === 'heartbeat') return { ...base, pubConnected: b.pubConnected === true, selfMuted: b.selfMuted === true };
  return base; // sync, leave
}

const OPS = { join: 'join', publish: 'publish', heartbeat: 'heartbeat', sync: 'sync', answer: 'syncAnswer', leave: 'leave' };

async function call(c, op, args) {
  const who = voiceWho(c.auth);
  if (!who) fail(401, 'Cần đăng nhập');
  const stub = c.env.ROOM.get(c.env.ROOM.idFromName('room'));
  const res = await stub.fetch('https://room/voice', { method: 'POST', body: JSON.stringify({ op, who, args }) });
  const data = await res.json();
  if (!res.ok) fail(res.status, data.error || 'Lỗi voice', data.code ? { code: data.code } : undefined);
  return { data, who };
}

const audit = (c, who, event) => c.bg(c.env.DB.prepare(
  "INSERT INTO voice_events (session_id, who, event, at) VALUES ((SELECT id FROM sessions WHERE status IN ('open','playing') ORDER BY id DESC LIMIT 1), ?, ?, ?)")
  .bind(who, event, Date.now()).run());

export const routes = [
  ['GET', '/api/voice', async (c) => (await call(c, 'snapshot')).data],
  ...Object.keys(OPS).map((op) => ['POST', `/api/voice/${op}`, async (c) => {
    const { data, who } = await call(c, OPS[op], op === 'join' ? undefined : voiceArgs(op, c.body));
    if (op === 'join' || op === 'leave') audit(c, who, op);
    return data;
  }]),
];
