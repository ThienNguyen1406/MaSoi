// Single realtime room. Hibernation API: sockets survive DO eviction, ping/pong handled without waking it.
import { DurableObject } from 'cloudflare:workers';
import { createVoice } from './voice.js';
import { sfuFromEnv } from './sfu.js';
import { label } from './game.js';

// Everyone who may be in voice right now: GM, assistant GM, and approved players holding an active role.
async function voiceRoster(env) {
  const s = await env.DB.prepare("SELECT id FROM sessions WHERE status IN ('open','playing') ORDER BY id DESC LIMIT 1").first();
  const m = new Map();
  if (!s) return m;
  m.set('gm', { pid: 'gm', kind: 'gm', name: 'Quản trò', life: 'alive' });
  m.set('assist', { pid: 'assist', kind: 'assist', name: 'Quản trò phụ', life: 'alive' });
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.emoji, p.name, p.suffix, sp.life FROM session_players sp
     JOIN players p ON p.id = sp.player_id
     JOIN assignments a ON a.session_id = sp.session_id AND a.player_id = sp.player_id AND a.active = 1
     WHERE sp.session_id = ? AND sp.status = 'approved' AND p.locked = 0`).bind(s.id).all();
  for (const r of results) m.set(`p:${r.id}`, { pid: `p:${r.id}`, kind: 'player', playerId: r.id, name: label(r), life: r.life });
  return m;
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.voice = createVoice({
      store: ctx.storage,
      sfu: sfuFromEnv(env),
      roster: () => voiceRoster(env),
      emit: (to, msg) => this.send(to, msg),
      defer: (p) => ctx.waitUntil(p.catch(() => {})),
      heartbeatMs: Number(env.VOICE_HEARTBEAT_TIMEOUT_MS) || 45_000,
    });
  }

  send(to, msg) {
    const data = JSON.stringify(msg);
    for (const tag of Array.isArray(to) ? to : [to]) {
      for (const ws of this.ctx.getWebSockets(tag)) {
        try { ws.send(data); } catch { /* socket already closing */ }
      }
    }
  }

  async arm() {
    const at = await this.voice.nextAlarmAt();
    if (at == null) await this.ctx.storage.deleteAlarm(); else await this.ctx.storage.setAlarm(Math.max(at, Date.now() + 1000));
  }

  async alarm() {
    try { await this.voice.onAlarm(); } finally { await this.arm(); }
  }

  // Worker -> DO only. Body {op, who, args}; `who` was derived from the verified cookie, never from the client.
  async voiceOp(req) {
    const { op, who, args } = await req.json();
    const v = this.voice;
    try {
      let out;
      if (op === 'snapshot') out = await v.snapshot();
      else if (op === 'join') out = await v.join({ pid: who });
      else if (op === 'leave') out = await v.leave(who, args);
      else if (['publish', 'heartbeat', 'sync'].includes(op)) out = await v[op](who, args);
      else if (op === 'syncAnswer') out = await v.syncAnswer(who, args);
      else return new Response(JSON.stringify({ error: 'Không hợp lệ' }), { status: 404 });
      await this.arm();
      return new Response(JSON.stringify(out ?? {}), { headers: { 'content-type': 'application/json' } });
    } catch (e) {
      if (!e.status) throw e;
      return new Response(JSON.stringify({ error: e.message, ...e.extra }), { status: e.status, headers: { 'content-type': 'application/json' } });
    }
  }

  async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === '/voice') return this.voiceOp(req);
    if (path === '/broadcast') {
      const { to, msg } = await req.json();
      this.send(to, msg);
      // Life / assignment changes always end in c.changed(): re-check who may speak.
      if (msg?.type === 'changed') this.ctx.waitUntil(this.voice.reconcile().then(() => this.arm()).catch(() => {}));
      return new Response('ok');
    }
    // X-Who is set by the Worker after verifying the cookie; the DO is not reachable otherwise.
    const who = req.headers.get('X-Who');
    if (!who || req.headers.get('Upgrade') !== 'websocket') return new Response('Bad request', { status: 400 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [who, 'all']);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage() {}

  webSocketClose(ws, code) {
    try { ws.close(code, 'bye'); } catch { /* 1005/1006 cannot be echoed */ }
  }
}
