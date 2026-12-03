import { isCode, parseMessage, addMember, originAllowed } from './protocol.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/rooms\/([^/]+)$/);
    if (!m) return new Response('wOOs rooms', { status: 404 });
    if (!originAllowed(request.headers.get('Origin'))) return new Response('forbidden', { status: 403 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const code = m[1].toUpperCase();
    if (!isCode(code)) return new Response('bad code', { status: 400 });
    return env.ROOM.get(env.ROOM.idFromName(code)).fetch(request);
  },
};

// Un salon = un Durable Object. Rien n'est stocké : les membres vivent dans les attachements des WebSockets.
export class Room {
  constructor(ctx) { this.ctx = ctx; }

  members(except) {
    return this.ctx.getWebSockets().filter((w) => w !== except).map((w) => w.deserializeAttachment()).filter(Boolean).sort((a, b) => a.id - b.id);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const r = addMember(this.members(server), url.searchParams.get('name'), { create: url.searchParams.get('create') === '1' });
    if (r.error) { server.send(JSON.stringify({ type: 'error', error: r.error })); server.close(1008, r.error); }
    else {
      server.serializeAttachment(r.member);
      this.announce(r.members, r.member.id);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  // `you` (id du nouvel arrivant) n'est envoyé qu'à lui ; les autres reçoivent seulement la liste.
  announce(members, youId, except) {
    for (const w of this.ctx.getWebSockets()) {
      const me = w.deserializeAttachment();
      if (me && w !== except) w.send(JSON.stringify({ type: 'members', members, ...(me.id === youId ? { you: youId } : {}) }));
    }
  }

  webSocketMessage(ws, raw) {
    const me = ws.deserializeAttachment();
    const msg = me && parseMessage(raw);
    if (!msg) return; // junk : ignoré
    if (msg.type === 'state' && me.host) {
      const out = JSON.stringify({ type: 'state', data: msg.data });
      for (const w of this.ctx.getWebSockets()) if (w !== ws) w.send(out);
    } else if (msg.type === 'action' && !me.host) {
      const host = this.ctx.getWebSockets().find((w) => w.deserializeAttachment()?.host);
      host?.send(JSON.stringify({ type: 'action', from: me.id, data: msg.data }));
    }
  }

  webSocketClose(ws) { this.left(ws); }
  webSocketError(ws) { this.left(ws); }

  left(ws) {
    const me = ws.deserializeAttachment();
    try { ws.close(1000, 'bye'); } catch { /* déjà fermé */ }
    if (!me) return;
    if (me.host) { // hôte parti : salon fermé pour tous
      for (const w of this.ctx.getWebSockets()) if (w !== ws) { try { w.send(JSON.stringify({ type: 'closed' })); w.close(1000, 'closed'); } catch { /* ignoré */ } }
    } else this.announce(this.members(ws), null, ws);
  }
}
