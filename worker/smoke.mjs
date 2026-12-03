// Test de fumée : deux clients WebSocket contre `npm run rooms:dev` (localhost:8787). Usage : node worker/smoke.mjs [ws://localhost:8787]
import assert from 'node:assert/strict';
const base = process.argv[2] ?? 'ws://localhost:8787';
const code = [...'KZPQ'].map((c, i) => 'ABCDEFGHJKMNPQRSTUVWXYZ'[(c.charCodeAt(0) + i + Date.now()) % 23]).join('');
const open = (c, name, create) => new Promise((res, rej) => {
  const ws = new WebSocket(`${base}/rooms/${c}?name=${encodeURIComponent(name)}${create ? '&create=1' : ''}`);
  const q = [], w = []; // messages reçus / attentes
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const f = w.shift(); f ? f(m) : q.push(m); };
  ws.onerror = rej;
  ws.next = (ms = 3000) => new Promise((ok, ko) => { if (q.length) return ok(q.shift()); const t = setTimeout(() => ko(new Error('timeout')), ms); w.push((m) => { clearTimeout(t); ok(m); }); });
  ws.closed = new Promise((ok) => (ws.onclose = ok));
  ws.onopen = () => res(ws);
});
const log = (...a) => console.log(...a);

const host = await open(code, 'nat', true);
let m = await host.next(); assert.equal(m.type, 'members'); assert.equal(m.members.length, 1); assert.ok(m.you); log('ok create', code, JSON.stringify(m));

const dup = await open(code, 'x', true); m = await dup.next(); assert.deepEqual([m.type, m.error], ['error', 'exists']); log('ok create on existing room -> exists');
const none = await open('ZZZZ', 'x', false); m = await none.next(); assert.equal(m.error, 'notfound'); log('ok join without host -> notfound');

const guest = await open(code, 'nat', false); // même nom : suffixé
m = await guest.next(); assert.equal(m.members.length, 2); assert.equal(m.members[1].name, 'nat 2'); log('ok join, duplicate name suffixed');
m = await host.next(); assert.equal(m.members.length, 2); log('ok host sees members');

host.send(JSON.stringify({ type: 'state', data: { kind: 'game', n: 1 } }));
m = await guest.next(); assert.deepEqual(m, { type: 'state', data: { kind: 'game', n: 1 } }); log('ok state relayed host -> guest');
guest.send(JSON.stringify({ type: 'action', data: { title: 'Nuit' } }));
m = await host.next(); assert.equal(m.type, 'action'); assert.equal(m.data.title, 'Nuit'); assert.ok(m.from); log('ok action relayed guest -> host, from =', m.from);
guest.send(JSON.stringify({ type: 'state', data: { cheat: true } })); guest.send('junk'); guest.send('x'.repeat(40000));
host.send(JSON.stringify({ type: 'state', data: { kind: 'ping' } }));
m = await guest.next(); assert.equal(m.data.kind, 'ping'); log('ok guest state / junk / oversize ignored');

guest.close(); m = await host.next(); assert.equal(m.type, 'members'); assert.equal(m.members.length, 1); log('ok guest leaves -> members');
const g2 = await open(code, 'Léa', false); await g2.next(); await host.next();
host.close(); m = await g2.next(); assert.equal(m.type, 'closed'); await g2.closed; log('ok host leaves -> closed, guest dropped');
const again = await open(code, 'Léa', false); m = await again.next(); assert.equal(m.error, 'notfound'); log('ok room gone');
log('SMOKE OK'); process.exit(0);
