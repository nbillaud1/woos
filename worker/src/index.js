import { isCode, parseMessage, addMember, removeMember, kickMember, originAllowed, makeToken, publicMembers, markAway, findByToken, comeBack, expire, nextDeadline, GRACE_MS } from './protocol.js';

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

// Un salon = un Durable Object. Les membres (avec leur token) sont dans le stockage du DO : un socket tombé ne retire pas le membre,
// il est marqué absent et retiré par l'alarme après GRACE_MS. Les attachements des sockets ne gardent que { id, host }.
// GRACE_MS est réglable par la variable d'environnement GRACE_MS (dev seulement : `wrangler dev --var GRACE_MS:2000`) ; défaut 60000.
export class Room {
  constructor(ctx, env) { this.ctx = ctx; this.grace = Number(env?.GRACE_MS) || GRACE_MS; }

  async load() { return (await this.ctx.storage.get('members')) ?? []; }
  async save(members) {
    if (!members.length) { await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); return; } // salon vide : plus rien
    await this.ctx.storage.put('members', members);
    const d = nextDeadline(members, this.grace);
    if (d) await this.ctx.storage.setAlarm(d); else await this.ctx.storage.deleteAlarm();
  }
  send(w, o) { try { w.send(JSON.stringify(o)); } catch { /* socket en fermeture */ } }

  // `you` (le membre qui arrive ou revient) reçoit son id et son token ; les autres, seulement la liste publique.
  announce(members, you) {
    const pub = publicMembers(members);
    for (const w of this.ctx.getWebSockets()) {
      const a = w.deserializeAttachment();
      if (a) this.send(w, { type: 'members', members: pub, ...(you && a.id === you.id ? { you: you.id, token: you.token } : {}) });
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    await this.sweep();
    const members = await this.load();
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const back = findByToken(members, url.searchParams.get('token'), Date.now(), this.grace);
    if (back) { // reprise : même id, même place ; l'éventuel ancien socket (coupure pas encore vue) est remplacé
      for (const w of this.ctx.getWebSockets()) if (w !== server && w.deserializeAttachment()?.id === back.id) { w.serializeAttachment(null); try { w.close(1000, 'replaced'); } catch { /* déjà fermé */ } }
      const next = comeBack(members, back.id);
      server.serializeAttachment({ id: back.id, host: back.host });
      await this.save(next);
      this.announce(next, back);
    } else {
      const r = addMember(members, url.searchParams.get('name'), { create: url.searchParams.get('create') === '1', token: makeToken() });
      if (r.error) { this.send(server, { type: 'error', error: r.error }); server.close(1008, r.error); }
      else {
        server.serializeAttachment({ id: r.member.id, host: r.member.host });
        await this.save(r.members);
        this.announce(r.members, r.member);
      }
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    const me = ws.deserializeAttachment();
    const msg = me && parseMessage(raw);
    if (!msg) return; // junk : ignoré
    if (msg.type === 'leave') return this.leave(ws, me);
    if (msg.type === 'kick') return this.kick(me, Number(msg.data.id));
    if (msg.type === 'state' && me.host) {
      for (const w of this.ctx.getWebSockets()) if (w !== ws) this.send(w, { type: 'state', data: msg.data });
    } else if (msg.type === 'action' && !me.host) {
      const host = this.ctx.getWebSockets().find((w) => w.deserializeAttachment()?.host);
      if (host) this.send(host, { type: 'action', from: me.id, data: msg.data });
    }
  }

  webSocketClose(ws) { return this.drop(ws); }
  webSocketError(ws) { return this.drop(ws); }
  alarm() { return this.sweep(); }

  // Invité retiré par l'hôte : prévenu (`kicked`), déconnecté, son token ne vaut plus rien.
  async kick(me, id) {
    const next = kickMember(await this.load(), me.id, id);
    if (!next) return;
    for (const w of this.ctx.getWebSockets()) if (w.deserializeAttachment()?.id === id) { w.serializeAttachment(null); this.send(w, { type: 'kicked' }); try { w.close(1000, 'kicked'); } catch { /* déjà fermé */ } }
    await this.save(next);
    this.announce(next);
  }

  // Départ volontaire : retrait immédiat (celui de l'hôte ferme le salon).
  async leave(ws, me) {
    const r = removeMember(await this.load(), me.id);
    ws.serializeAttachment(null);
    try { ws.close(1000, 'bye'); } catch { /* déjà fermé */ }
    if (r.closed) await this.closeAll(); else { await this.save(r.members); this.announce(r.members); }
  }

  // Socket tombé sans `leave` : membre absent, retiré par l'alarme si rien ne revient.
  async drop(ws) {
    const me = ws.deserializeAttachment();
    try { ws.close(1000, 'bye'); } catch { /* déjà fermé */ }
    if (!me) return;
    const members = await this.load();
    if (!members.some((m) => m.id === me.id)) return;
    const next = markAway(members, me.id, Date.now());
    await this.save(next);
    this.announce(next);
  }

  // Délais écoulés : absents retirés ; l'hôte retiré ferme le salon.
  async sweep() {
    const members = await this.load();
    const r = expire(members, Date.now(), this.grace);
    if (!r.changed) { const d = nextDeadline(members, this.grace); if (d) await this.ctx.storage.setAlarm(d); return; }
    if (r.closed) await this.closeAll(); else { await this.save(r.members); this.announce(r.members); }
  }

  async closeAll() {
    for (const w of this.ctx.getWebSockets()) { this.send(w, { type: 'closed' }); try { w.close(1000, 'closed'); } catch { /* ignoré */ } }
    await this.save([]);
  }
}
