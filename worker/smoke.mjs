// Test de fumée : clients WebSocket contre `npm run rooms:dev` (localhost:8787). Usage : node worker/smoke.mjs [ws://localhost:8787]
// Le test d'expiration demande un délai court : lancer le Worker avec `npx wrangler dev --config worker/wrangler.toml --port 8787 --var GRACE_MS:2000`
// et passer GRACE_MS=2000 à ce script (sinon l'expiration, 60 s, n'est pas testée).
import assert from 'node:assert/strict';
const base = process.argv[2] ?? 'ws://localhost:8787';
const code = [...'KZPQ'].map((c, i) => 'ABCDEFGHJKMNPQRSTUVWXYZ'[(c.charCodeAt(0) + i + Date.now()) % 23]).join('');
const GRACE = Number(process.env.GRACE_MS) || 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (c, name, create, token) => new Promise((res, rej) => {
  const ws = new WebSocket(`${base}/rooms/${c}?name=${encodeURIComponent(name)}${create ? '&create=1' : ''}${token ? `&token=${token}` : ''}`);
  const q = [], w = []; // messages reçus / attentes
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const f = w.shift(); f ? f(m) : q.push(m); };
  ws.onerror = rej;
  ws.next = (ms = 3000) => new Promise((ok, ko) => { if (q.length) return ok(q.shift()); const t = setTimeout(() => ko(new Error('timeout')), ms); w.push((m) => { clearTimeout(t); ok(m); }); });
  ws.closed = new Promise((ok) => (ws.onclose = ok));
  ws.onopen = () => res(ws);
});
const log = (...a) => console.log(...a);

const host = await open(code, 'nat', true);
let m = await host.next(); assert.equal(m.type, 'members'); assert.equal(m.members.length, 1); assert.ok(m.you); assert.ok(/^[A-Za-z0-9_-]{22}$/.test(m.token)); const hostTok = m.token; log('ok create', code, 'token ok (22 chars)', JSON.stringify({ ...m, token: '…' }));

const dup = await open(code, 'x', true); m = await dup.next(); assert.deepEqual([m.type, m.error], ['error', 'exists']); log('ok create on existing room -> exists');
const none = await open('ZZZZ', 'x', false); m = await none.next(); assert.equal(m.error, 'notfound'); log('ok join without host -> notfound');

const guest = await open(code, 'nat', false); // même nom : suffixé
m = await guest.next(); assert.equal(m.members.length, 2); assert.equal(m.members[1].name, 'nat 2'); const guestTok = m.token; assert.ok(guestTok && guestTok !== hostTok); log('ok join, duplicate name suffixed');
m = await host.next(); assert.equal(m.members.length, 2); log('ok host sees members');

host.send(JSON.stringify({ type: 'state', data: { kind: 'game', n: 1 } }));
m = await guest.next(); assert.deepEqual(m, { type: 'state', data: { kind: 'game', n: 1 } }); log('ok state relayed host -> guest');
guest.send(JSON.stringify({ type: 'action', data: { title: 'Nuit' } }));
m = await host.next(); assert.equal(m.type, 'action'); assert.equal(m.data.title, 'Nuit'); assert.ok(m.from); log('ok action relayed guest -> host, from =', m.from);
guest.send(JSON.stringify({ type: 'state', data: { cheat: true } })); guest.send('junk'); guest.send('x'.repeat(40000));
host.send(JSON.stringify({ type: 'state', data: { kind: 'ping' } }));
m = await guest.next(); assert.equal(m.data.kind, 'ping'); log('ok guest state / junk / oversize ignored');

// --- J11 : reconnexion ---
guest.close(); m = await host.next(); assert.equal(m.type, 'members'); assert.equal(m.members.length, 2); assert.equal(m.members[1].away, true);
assert.ok(!JSON.stringify(m).includes('token')); log('ok guest dropped without leave -> still listed, away:true, no token leaked');
const gId = m.members[1].id, gTok = guestTok;
const guestB = await open(code, 'whoever', false, gTok); m = await guestB.next();
assert.equal(m.you, gId); assert.equal(m.token, gTok); assert.equal(m.members[1].name, 'nat 2'); assert.equal(m.members[1].away, undefined); log('ok guest reconnects with token -> same id', gId, 'and name');
m = await host.next(); assert.equal(m.members.length, 2); assert.equal(m.members[1].away, undefined); log('ok host sees guest back');
guestB.send(JSON.stringify({ type: 'action', data: { title: 'Retour' } })); m = await host.next(); assert.equal(m.from, gId); log('ok relay works after reconnection');
const stale = await open(code, 'Zed', false, 'not-a-real-token'); m = await stale.next(); assert.equal(m.members.length, 3); assert.notEqual(m.you, gId); log('ok wrong token ignored -> normal join, new id', m.you);
await host.next(); stale.send(JSON.stringify({ type: 'leave' })); await guestB.next(); await guestB.next(); m = await host.next(); assert.equal(m.members.length, 2); log('ok explicit leave -> immediate removal (no away)');

host.close(); m = await guestB.next(); assert.equal(m.type, 'members'); assert.equal(m.members[0].away, true); assert.equal(m.members[0].host, true); log('ok host dropped -> guest sees host away, room still open');
const hostB = await open(code, 'x', false, hostTok); m = await hostB.next(); assert.equal(m.you, 1); assert.equal(m.members[0].host, true); assert.equal(m.members[0].away, undefined); log('ok host reconnects with token -> same id 1, still host');
m = await guestB.next(); assert.equal(m.members[0].away, undefined); log('ok guest sees host back');
hostB.send(JSON.stringify({ type: 'state', data: { kind: 'game', n: 2 } })); m = await guestB.next(); assert.equal(m.data.n, 2); log('ok host -> guest relay works again');

if (GRACE) {
  guestB.close(); m = await hostB.next(); assert.equal(m.members[1].away, true);
  await sleep(GRACE + 1500); m = await hostB.next(); assert.equal(m.members.length, 1); log('ok away guest removed after grace (' + GRACE + ' ms)');
  hostB.close(); await sleep(GRACE + 1500);
  const gone = await open(code, 'Léa', false); m = await gone.next(); assert.equal(m.error, 'notfound'); log('ok last member away past grace -> room disappears');
  const h2 = await open(code, 'h2', true); m = await h2.next(); const g3 = await open(code, 'g3', false); await g3.next(); await h2.next();
  h2.close(); m = await g3.next(); assert.equal(m.members[0].away, true);
  await sleep(GRACE + 1500); m = await g3.next(); assert.equal(m.type, 'closed'); await g3.closed; log('ok host away past grace -> closed for guests');
} else {
  hostB.send(JSON.stringify({ type: 'leave' })); m = await guestB.next(); assert.equal(m.type, 'closed'); log('ok host explicit leave -> closed (expiry not tested: GRACE_MS not set)');
}
log('SMOKE OK'); process.exit(0);
