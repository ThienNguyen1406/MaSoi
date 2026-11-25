// Single realtime room. Hibernation API: sockets survive DO eviction, ping/pong handled without waking it.
import { DurableObject } from 'cloudflare:workers';

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(req) {
    if (new URL(req.url).pathname === '/broadcast') {
      const { to, msg } = await req.json();
      const data = JSON.stringify(msg);
      for (const tag of Array.isArray(to) ? to : [to]) {
        for (const ws of this.ctx.getWebSockets(tag)) {
          try { ws.send(data); } catch { /* socket already closing */ }
        }
      }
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
