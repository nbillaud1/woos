import { describe, it, expect, vi } from 'vitest';
import { createController } from '../src/controller.js';
import { splitLine } from '../src/lyrics/match.js';
import { validateWords } from '../src/data/validate.js';
import fr from '../src/i18n/fr.js';
import en from '../src/i18n/en.js';
import { readFileSync } from 'node:fs';

const words = Array.from({ length: 20 }, (_, i) => `mot${i}`);
const song = (plainLyrics) => ({ trackName: 'Titre', artistName: 'Artiste', instrumental: false, plainLyrics });
const mk = (search, extra = {}) => {
  let t = 0;
  const c = createController({ search, now: () => t, clock: () => t, ...extra });
  c.dispatch({ type: 'START', players: ['A', 'B'], words });
  return { c, adv: (ms) => (t += ms) };
};
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('controller', () => {
  it('valid : +1 et phase shown avec la ligne', async () => {
    const { c } = mk(async () => [song('une mot0 ici')]);
    c.dispatch({ type: 'SUBMIT', title: 'x' });
    expect(c.getState().phase).toBe('checking');
    await flush();
    const s = c.getState();
    expect(s.phase).toBe('shown');
    expect(s.players[0].score).toBe(1);
    expect(s.result).toMatchObject({ status: 'valid', artist: 'Artiste', line: 'une mot0 ici' });
  });
  it('invalid : le même joueur retente', async () => {
    const { c } = mk(async () => [song('rien')]);
    c.dispatch({ type: 'SUBMIT', title: 'x' });
    await flush();
    expect(c.getState()).toMatchObject({ phase: 'turn', flash: 'absent', current: 0 });
  });
  it('réseau en échec (search renvoie []) : judge, puis refus = fin du tour', async () => {
    const { c } = mk(async () => []);
    c.dispatch({ type: 'SUBMIT', title: 'x' });
    await flush();
    expect(c.getState().phase).toBe('judge');
    c.dispatch({ type: 'JUDGE', ok: false });
    expect(c.getState().phase).toBe('roundOver');
  });
  it("le chrono ne bouge pas pendant la vérification", async () => {
    let release;
    const { c, adv } = mk(() => new Promise((r) => (release = r)));
    adv(10000);
    c.dispatch({ type: 'SUBMIT', title: 'x' });
    adv(60000);
    c.dispatch({ type: 'TICK' });
    expect(c.getState().phase).toBe('checking');
    release([song('rien')]);
    await flush();
    expect(c.getState().deadline).toBe(70000 + 20000);
  });
  it('la requête est annulée si on quitte checking', () => {
    let sig;
    const { c } = mk((_t, o) => { sig = o.signal; return new Promise(() => {}); });
    c.dispatch({ type: 'SUBMIT', title: 'x' });
    expect(sig.aborted).toBe(false);
    c.dispatch({ type: 'START', players: ['A'], words });
    expect(sig.aborted).toBe(true);
  });
  it('un titre déjà cité ne lance pas de recherche', async () => {
    const search = vi.fn(async () => [song('mot0')]);
    const { c, adv } = mk(search);
    c.dispatch({ type: 'SUBMIT', title: 'Hello' });
    await flush();
    adv(3000);
    c.dispatch({ type: 'TICK' });
    c.dispatch({ type: 'SUBMIT', title: 'hello!' });
    expect(search).toHaveBeenCalledTimes(1);
    expect(c.getState().flash).toBe('dup');
  });
  it('--debug : journalise la durée', async () => {
    const log = vi.fn();
    const { c } = mk(async () => [], { debug: true, log });
    c.dispatch({ type: 'SUBMIT', title: 'x' });
    await flush();
    expect(log.mock.calls[0][0]).toMatch(/verification \d+ ms/);
  });
  it('historique : un tour terminé est conservé avec ses titres', async () => {
    const { c, adv } = mk(async () => [song('mot0')]);
    c.dispatch({ type: 'SUBMIT', title: 'Hello' });
    await flush();
    adv(3000); c.dispatch({ type: 'TICK' });
    adv(31000); c.dispatch({ type: 'TICK' });
    expect(c.getState().phase).toBe('roundOver');
    expect(c.getRounds()).toHaveLength(1);
    expect(c.getRounds()[0]).toMatchObject({ round: 1, word: 'mot0' });
    expect(c.getRounds()[0].cited[0].title).toBe('Hello');
  });
});

describe('splitLine', () => {
  it('sépare avant / mot / après', () => expect(splitLine('une nuit douce', 'nuit')).toEqual({ before: 'une ', match: 'nuit', after: ' douce' }));
  it('garde la casse du texte', () => expect(splitLine("l'Amour est là", 'amour').match).toBe('Amour'));
  it('coupe les longues lignes autour du mot', () => {
    const r = splitLine('a'.repeat(300) + ' nuit ' + 'b'.repeat(300), 'nuit', 120);
    expect(r.before.length + r.match.length + r.after.length).toBeLessThanOrEqual(125);
    expect(r.match).toBe('nuit');
  });
});

describe('données et i18n', () => {
  it.each(['fr', 'en', 'es'])('%s.json valide', (l) => {
    const d = JSON.parse(readFileSync(new URL(`../src/data/${l}.json`, import.meta.url), 'utf8'));
    expect(validateWords(d)).toEqual([]);
  });
  it('validateWords rejette espace, chiffre, doublon, longueur', () => {
    const d = JSON.parse(readFileSync(new URL('../src/data/fr.json', import.meta.url), 'utf8'));
    d.random = ['a b', 'x1', 'amour', 'Amour', 'abcdefghijklm'];
    expect(validateWords(d).length).toBeGreaterThanOrEqual(5);
  });
  it('fr et en ont exactement les mêmes clés', () => expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort()));
  it('aucune valeur vide', () => [...Object.values(fr), ...Object.values(en)].forEach((v) => expect(v.length).toBeGreaterThan(0)));
});

describe('controller : départ en ligne', () => {
  it('fin directe par départ : le tour en cours est gardé dans le récapitulatif', async () => {
    const { c } = mk(async () => [song('une mot0 ici')]);
    c.dispatch({ type: 'SUBMIT', title: 'x' }); await flush();
    c.dispatch({ type: 'LEAVE', index: 1 });
    expect(c.getState().phase).toBe('over');
    expect(c.getRounds()).toEqual([expect.objectContaining({ round: 1, cited: [expect.anything()] })]);
  });
});
