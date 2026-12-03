import { describe, it, expect } from 'vitest';
import { addMember, removeMember, parseMessage, makeToken, publicMembers, markAway, findByToken, comeBack, expire, nextDeadline, GRACE_MS } from '../worker/src/protocol.js';
import { validSession, ssSave, ssLoad, ssClear, backoff, SESSION_KEY, connect } from '../src/online/client.js';
import { snapshotGame, validCurrent } from '../src/store/storage.js';
import { createGame, step } from '../src/core/game.js';
import fr from '../src/i18n/fr.js';
import en from '../src/i18n/en.js';

const room = () => { // hôte + 2 invités avec tokens
  let r = addMember([], 'nat', { create: true, token: 'T-host-0123456789abc' });
  r = addMember(r.members, 'Léa', { token: 'T-lea-0123456789abcd' });
  return addMember(r.members, 'Bob', { token: 'T-bob-0123456789abcd' }).members;
};
const mem = (ms, n) => ms.find((m) => m.name === n);

describe('token', () => {
  it('16 octets aléatoires en base64url (22 caractères), différents à chaque tirage', () => {
    const a = makeToken(), b = makeToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/); expect(a).not.toBe(b);
    expect(makeToken((u) => u.fill(251))).toBe('-_v7-_v7-_v7-_v7-_v7-w'.slice(0, 22)); // 0xFB… : « + » et « / » deviennent « - » et « _ »
  });
  it('donné à addMember, gardé ; jamais dans la vue publique', () => {
    const ms = room(); expect(ms[0].token).toBe('T-host-0123456789abc');
    expect(JSON.stringify(publicMembers(ms))).not.toContain('T-');
  });
});

describe('absence et reprise', () => {
  it('socket tombé : marqué absent, reste dans la liste, `away: true` en public', () => {
    const ms = markAway(room(), 2, 1000);
    expect(ms).toHaveLength(3); expect(publicMembers(ms).find((m) => m.id === 2).away).toBe(true); expect(publicMembers(ms).find((m) => m.id === 3).away).toBeUndefined();
  });
  it('reprise par token dans le délai : même membre (id, nom, hôte, place) ; l’absence est levée', () => {
    const ms = markAway(room(), 2, 1000);
    const m = findByToken(ms, 'T-lea-0123456789abcd', 1000 + GRACE_MS - 1); expect(m).toMatchObject({ id: 2, name: 'Léa', host: false });
    const back = comeBack(ms, 2); expect(back.map((x) => x.id)).toEqual([1, 2, 3]); expect(back[1].away).toBeUndefined();
  });
  it('socket pas encore vu comme tombé : le bon token reprend aussi la place', () => {
    expect(findByToken(room(), 'T-bob-0123456789abcd', 5)?.id).toBe(3);
  });
  it('token faux, vide, absent ou périmé : null (adhésion normale)', () => {
    const ms = markAway(room(), 2, 1000);
    for (const t of ['nope', '', null, undefined, 'T-bob-0123456789abcd-x']) expect(findByToken(ms, t, 1500)).toBeNull();
    expect(findByToken(ms, 'T-lea-0123456789abcd', 1000 + GRACE_MS)).toBeNull();
  });
  it('après expiration : l’invité est retiré, les autres restent', () => {
    const ms = markAway(room(), 2, 1000);
    expect(expire(ms, 1000 + GRACE_MS - 1)).toMatchObject({ changed: false, closed: false });
    const r = expire(ms, 1000 + GRACE_MS); expect(r.members.map((m) => m.id)).toEqual([1, 3]); expect(r).toMatchObject({ changed: true, closed: false });
  });
  it('hôte absent puis expiré : salon fermé et vidé ; le dernier membre expiré : salon vide', () => {
    expect(expire(markAway(room(), 1, 0), GRACE_MS)).toEqual({ members: [], closed: true, changed: true });
    const solo = markAway(addMember([], 'a', { create: true }).members, 1, 0);
    expect(expire(solo, GRACE_MS).members).toEqual([]);
  });
  it('délai personnalisé (dev) et prochaine échéance de l’alarme', () => {
    const ms = markAway(markAway(room(), 2, 500), 3, 100);
    expect(nextDeadline(ms)).toBe(100 + GRACE_MS); expect(nextDeadline(ms, 2000)).toBe(2100); expect(nextDeadline(room())).toBeNull();
    expect(expire(ms, 2600, 2000).members.map((m) => m.id)).toEqual([1]);
  });
  it('départ volontaire : retrait immédiat (hôte : fermeture)', () => {
    const ms = room(); expect(removeMember(ms, 2).members.map((m) => m.id)).toEqual([1, 3]); expect(removeMember(ms, 1).closed).toBe(true);
  });
  it('`leave` est un message valide sans données ; le reste est inchangé', () => {
    expect(parseMessage('{"type":"leave"}')).toEqual({ type: 'leave', data: {} }); expect(parseMessage('{"type":"members","data":{}}')).toBeNull();
  });
});

describe('session de l’onglet (sessionStorage)', () => {
  const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
  const ok = { code: 'KZPQ', token: 'x'.repeat(22), name: 'Léa', role: 'guest' };
  it('sauvegarde, relecture, effacement', () => {
    const st = store(); ssSave(SESSION_KEY, ok, st); expect(ssLoad(SESSION_KEY, validSession, st)).toEqual(ok);
    ssClear(SESSION_KEY, st); expect(ssLoad(SESSION_KEY, validSession, st)).toBeNull();
  });
  it('contenu invalide ou abîmé : ignoré ; stockage absent : sans erreur', () => {
    const st = store(); st.setItem(SESSION_KEY, '{oops'); expect(ssLoad(SESSION_KEY, validSession, st)).toBeNull();
    for (const bad of [{ ...ok, code: 'abc' }, { ...ok, token: 'court' }, { ...ok, role: 'x' }, { ...ok, name: 3 }, null]) { ssSave(SESSION_KEY, bad, st); expect(ssLoad(SESSION_KEY, validSession, st)).toBeNull(); }
    expect(() => { ssSave('k', 1, undefined); ssClear('k', undefined); expect(ssLoad('k', undefined, undefined)).toBeNull(); }).not.toThrow();
  });
  it('reprise : délais 1, 2, 4, 8 s puis plafonnés', () => { expect([0, 1, 2, 3, 4, 9].map(backoff)).toEqual([1000, 2000, 4000, 8000, 8000, 8000]); });
});

describe('client : token dans l’URL, leave, token reçu', () => {
  function fake() { const made = []; class WS { constructor(u) { this.url = u; this.readyState = 1; this.sent = []; made.push(this); } send(x) { this.sent.push(x); } close() { this.readyState = 3; } } return { WS, made }; }
  it('?token= seulement si fourni ; onMembers reçoit le token ; leave envoie puis ferme sans onFail', () => {
    const { WS, made } = fake(), got = [], f = [];
    const c = connect({ url: 'ws://x', code: 'KZPQ', name: 'a', token: 'AbC_-1', WS }, { onMembers: (m, y, tk) => got.push([y, tk]), onFail: (r) => f.push(r) });
    expect(made[0].url).toContain('&token=AbC_-1');
    made[0].onmessage({ data: JSON.stringify({ type: 'members', members: [], you: 2, token: 'tk' }) }); expect(got).toEqual([[2, 'tk']]);
    c.leave(); expect(JSON.parse(made[0].sent[0])).toEqual({ type: 'leave', data: {} }); made[0].onclose?.(); expect(f).toEqual([]);
    connect({ url: 'ws://x', code: 'KZPQ', name: 'a', WS }, {}); expect(made[1].url).not.toContain('token');
  });
});

describe('partie de l’hôte : sauvegarde et reprise (aller-retour)', () => {
  it('snapshotGame fige le chrono et passe par JSON ; la reprise donne une partie valide qui continue', () => {
    const s = createGame({ players: ['nat', 'Léa'], words: ['nuit', 'feu', 'mer', 'ciel', 'vent'], turnMs: 30000, now: 1000 });
    const snap = JSON.parse(JSON.stringify({ code: 'KZPQ', ...snapshotGame(s, [], 11000), roster: [1, 2], last: 'x' }));
    expect(validCurrent(snap)).toBeTruthy(); expect(snap.state.deadline).toBeNull(); expect(snap.state.remainingMs).toBe(20000);
    const r = step(snap.state, { type: 'RESUME', now: 50000 }); expect(r.deadline).toBe(70000); expect(r.current).toBe(s.current);
  });
});

describe('textes de reconnexion', () => {
  it('FR et EN', () => { for (const k of ['reconnecting', 'hostAway', 'awayTag']) { expect(fr[k]).toBeTruthy(); expect(en[k]).toBeTruthy(); } expect(fr.hostAway).toContain('{name}'); expect(en.hostAway).toContain('{name}'); });
});
