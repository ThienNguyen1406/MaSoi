import { DurableObject } from 'cloudflare:workers';

const TARGET = 'https://wolf-ghost.lumen-presence.workers.dev';

export default {
  fetch(req) {
    const u = new URL(req.url);
    // 302 (not 301) so browsers don't cache it forever if the main address ever changes.
    return Response.redirect(TARGET + u.pathname + u.search, 302);
  },
};

export class Room extends DurableObject {}
