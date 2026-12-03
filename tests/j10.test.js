import { describe, it, expect } from 'vitest';
import { ALPHABET, makeCode, isCode, cleanCode, cleanName, uniqueName, parseMessage, addMember, removeMember, originAllowed, MAX_MSG } from '../worker/src/protocol.js';
import { createGame, step } from '../src/core/game.js';
import { connect } from '../src/online/client.js';
import fr from '../src/i18n/fr.js';
import en from '../src/i18n/en.js';

describe('code du salon', () => {
  it('alphabet sans lettres ambiguës', () => { for (const c of 'ILO01') expect(ALPHABET).not.toContain(c); expect(new Set(ALPHABET).size).toBe(ALPHABET.length); });
  it('4 lettres de l’alphabet, quelle que soit l’aléa', () => {
    for (let i = 0; i < 200; i++) expect(isCode(makeCode())).toBe(true);
    expect(makeCode(() => 0)).toBe('AAAA'); expect(makeCode(() => 0.999999)).toBe('ZZZZ');
  });
  it('rejette ce qui n’est pas un code', () => { for (const c of ['', 'ABC', 'ABCDE', 'abcd', 'ABCO', 'AB1D', null, 12]) expect(isCode(c)).toBe(false); });
  it('cleanCode : majuscules, lettres valides, 4 au plus', () => { expect(cleanCode('kz-pq9x')).toBe('KZPQ'); expect(cleanCode('iol')).toBe(''); expect(cleanCode(null)).toBe(''); });
});

describe('noms', () => {
  it('rogne, espaces réduits, 20 caractères, vide refusé', () => {
    expect(cleanName('  Léa   B ')).toBe('Léa B'); expect(cleanName('x'.repeat(30))).toHaveLength(20); expect(cleanName('   ')).toBeNull(); expect(cleanName(undefined)).toBeNull();
  });
  it('suffixe si le nom existe (sans tenir compte de la casse), reste ≤ 20', () => {
    expect(uniqueName('nat', ['Nat'])).toBe('nat 2'); expect(uniqueName('nat', ['nat', 'nat 2'])).toBe('nat 3'); expect(uniqueName('Léa', ['nat'])).toBe('Léa');
    expect([...uniqueName('x'.repeat(20), ['x'.repeat(20)])].length).toBeLessThanOrEqual(20);
  });
});

describe('messages', () => {
  const ok = (o) => parseMessage(JSON.stringify(o));
  it('accepte state et action avec un objet', () => { expect(ok({ type: 'state', data: { a: 1 } })).toEqual({ type: 'state', data: { a: 1 } }); expect(ok({ type: 'action', data: {} })?.type).toBe('action'); });
  it('rejette le n’importe quoi', () => {
    for (const raw of ['junk', '', '{}', 'null', '[]', '{"type":"x","data":{}}', '{"type":"state"}', '{"type":"state","data":3}', '{"type":"state","data":[1]}', '{"type":"members","data":{}}', 42, null, {}])
      expect(parseMessage(raw)).toBeNull();
  });
  it('rejette plus de 32 Ko', () => {
    const big = JSON.stringify({ type: 'state', data: { s: 'x'.repeat(MAX_MSG) } });
    expect(big.length).toBeGreaterThan(MAX_MSG); expect(parseMessage(big)).toBeNull();
  });
});

describe('membres', () => {
  const host = addMember([], 'nat', { create: true });
  it('créer puis rejoindre, ordre d’arrivée, hôte marqué', () => {
    expect(host.member).toEqual({ id: 1, name: 'nat', host: true });
    const g = addMember(host.members, 'Léa'); expect(g.members.map((m) => m.name)).toEqual(['nat', 'Léa']); expect(g.member.host).toBe(false);
  });
  it('créer un salon dont l’hôte est présent : erreur ; rejoindre sans hôte : introuvable', () => {
    expect(addMember(host.members, 'x', { create: true }).error).toBe('exists'); expect(addMember([], 'x').error).toBe('notfound');
  });
  it('nom en double suffixé, nom vide refusé', () => { expect(addMember(host.members, 'NAT').member.name).toBe('NAT 2'); expect(addMember(host.members, '  ').error).toBe('name'); });
  it('8 membres au plus', () => {
    let ms = host.members; for (let i = 2; i <= 8; i++) ms = addMember(ms, `j${i}`).members;
    expect(ms).toHaveLength(8); expect(addMember(ms, 'j9').error).toBe('full');
  });
  it('un invité part : retiré ; l’hôte part : salon fermé et vidé', () => {
    const ms = addMember(host.members, 'Léa').members;
    expect(removeMember(ms, 2)).toEqual({ members: [ms[0]], closed: false });
    expect(removeMember(ms, 1)).toEqual({ members: [], closed: true });
    expect(removeMember(ms, 99).closed).toBe(false);
  });
});

describe('origine', () => {
  it('localhost et GitHub Pages seulement (sans Origin : hors navigateur)', () => {
    for (const o of ['http://localhost:4181', 'http://localhost', 'http://127.0.0.1:5173', 'https://nbillaud1.github.io', null]) expect(originAllowed(o)).toBe(true);
    for (const o of ['https://evil.example', 'http://localhost.evil.com', 'https://nbillaud1.github.io.evil.com', 'http://nbillaud1.github.io']) expect(originAllowed(o)).toBe(false);
  });
});

describe('départ d’un joueur en ligne (step LEAVE)', () => {
  const g3 = () => createGame({ players: ['a', 'b', 'c'], words: ['un', 'deux'], now: 0 });
  it('sorti de la rotation, score gardé', () => {
    let s = step(g3(), { type: 'LEAVE', index: 1 }); expect(s.players[1].out).toBe(true);
    s = { ...s, phase: 'shown', current: 0, until: 0, deadline: null };
    expect(step(s, { type: 'TICK', now: 1 }).current).toBe(2); // b est sauté
  });
  it('le tour du partant s’arrête ; le suivant saute les partants', () => {
    let s = step(g3(), { type: 'LEAVE', index: 0 }); expect(s.phase).toBe('roundOver'); expect(s.endReason).toBe('left');
    s = step(s, { type: 'NEXT', now: 5 }); expect(s.starter).toBe(1); expect(s.current).toBe(1);
  });
  it('il ne reste qu’un joueur : fin de partie ; départ répété ou inconnu : sans effet', () => {
    let s = step(g3(), { type: 'LEAVE', index: 1 }); s = step(s, { type: 'LEAVE', index: 2 }); expect(s.phase).toBe('over');
    const s0 = g3(); expect(step(s0, { type: 'LEAVE', index: 9 })).toBe(s0);
    const s1 = step(s0, { type: 'LEAVE', index: 1 }); expect(step(s1, { type: 'LEAVE', index: 1 })).toBe(s1);
  });
  it('sans départ la rotation est inchangée', () => {
    const s = { ...g3(), phase: 'shown', until: 0, deadline: null }; expect(step(s, { type: 'TICK', now: 1 }).current).toBe(1);
  });
});

describe('client WebSocket (faux WS)', () => {
  const fake = () => { const made = []; class WS { constructor(u) { this.url = u; this.readyState = 1; this.sent = []; made.push(this); } send(x) { this.sent.push(x); } close() { this.onclose?.(); } } return { WS, made }; };
  const recv = (ws, o) => ws.onmessage({ data: JSON.stringify(o) });
  it('URL, messages reçus, envoi borné', () => {
    const { WS, made } = fake(), got = [];
    const c = connect({ url: 'ws://x', code: 'KZPQ', name: 'Léa B', create: true, WS }, { onMembers: (m, y) => got.push(['m', m.length, y]), onState: (d) => got.push(['s', d]), onAction: (f, d) => got.push(['a', f, d]), onFail: (r) => got.push(['f', r]) });
    expect(made[0].url).toBe('ws://x/rooms/KZPQ?name=L%C3%A9a%20B&create=1');
    recv(made[0], { type: 'members', members: [{}], you: 1 }); recv(made[0], { type: 'state', data: { k: 1 } }); recv(made[0], { type: 'action', from: 2, data: { title: 't' } });
    made[0].onmessage({ data: 'not json' }); recv(made[0], { type: 'zzz' });
    expect(got).toEqual([['m', 1, 1], ['s', { k: 1 }], ['a', 2, { title: 't' }]]);
    c.send('action', { title: 'x' }); expect(JSON.parse(made[0].sent[0])).toEqual({ type: 'action', data: { title: 'x' } });
    c.send('state', { s: 'x'.repeat(MAX_MSG) }); expect(made[0].sent).toHaveLength(1);
  });
  it('erreurs : refus serveur, injoignable, coupé, fermé par l’hôte (une seule fois)', () => {
    const run = (fn) => { const { WS, made } = fake(), f = []; connect({ code: 'KZPQ', name: 'a', WS }, { onFail: (r) => f.push(r), onMembers() {} }); fn(made[0]); return f; };
    expect(run((w) => { recv(w, { type: 'error', error: 'notfound' }); w.onclose(); })).toEqual(['notfound']);
    expect(run((w) => w.onclose())).toEqual(['unreachable']);
    expect(run((w) => { recv(w, { type: 'members', members: [], you: 1 }); w.onclose(); })).toEqual(['lost']);
    expect(run((w) => { recv(w, { type: 'members', members: [], you: 1 }); recv(w, { type: 'closed' }); w.onclose(); })).toEqual(['closed']);
  });
});

describe('textes FR / EN du salon', () => {
  it('mêmes clés dans les deux langues', () => { expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort()); });
});
