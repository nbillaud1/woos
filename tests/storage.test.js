import { describe, it, expect, vi } from 'vitest';
import { createStore, addHistory, snapshotGame, validSettings, HISTORY_MAX } from '../src/store/storage.js';
import { createGame, step } from '../src/core/game.js';
import { validateList } from '../src/data/validate.js';
import { nextQuality } from '../src/three/stage.js';
import fr from '../src/i18n/fr.js';
import en from '../src/i18n/en.js';

const fake = (over = {}) => {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), ...over };
};

describe('storage', () => {
  it('aller-retour save / load', () => {
    const f = fake(); const s = createStore(() => f);
    expect(s.save('settings', { players: ['A'] })).toBe(true);
    expect(s.load('settings', null)).toEqual({ players: ['A'] });
    expect(f.m.has('woos.v1.settings')).toBe(true);
  });
  it('clé absente : valeur par défaut', () => expect(createStore(() => fake()).load('lists', [])).toEqual([]));
  it('JSON corrompu : copié dans woos.corrupt.<clé>, défaut rendu', () => {
    const f = fake(); f.m.set('woos.v1.lists', '{pas du json');
    expect(createStore(() => f).load('lists', [])).toEqual([]);
    expect(f.m.get('woos.corrupt.lists')).toBe('{pas du json');
    expect(f.m.has('woos.v1.lists')).toBe(false);
  });
  it('forme invalide : traitée comme corrompue', () => {
    const f = fake(); f.m.set('woos.v1.settings', JSON.stringify({ players: 3 }));
    expect(createStore(() => f).load('settings', 'def', validSettings)).toBe('def');
    expect(f.m.has('woos.corrupt.settings')).toBe(true);
  });
  it('quota dépassé : save renvoie false et prévient', () => {
    const warn = vi.fn();
    const f = fake({ setItem() { throw new DOMException('full', 'QuotaExceededError'); } });
    expect(createStore(() => f, warn).save('lists', [])).toBe(false);
    expect(warn).toHaveBeenCalledWith('quota');
  });
  it('localStorage indisponible (accès qui lève) : rien ne plante', () => {
    const warn = vi.fn();
    const s = createStore(() => { throw new Error('SecurityError'); }, warn);
    expect(s.available()).toBe(false);
    expect(s.load('lists', [1])).toEqual([1]);
    expect(s.save('lists', [])).toBe(false);
    expect(warn).toHaveBeenCalledWith('unavailable');
    expect(() => { s.migrate(); s.remove('x'); }).not.toThrow();
  });
  it('getItem qui lève : défaut', () => {
    const f = fake({ getItem() { throw new Error('boom'); } });
    expect(createStore(() => f).load('lists', [])).toEqual([]);
  });
  it('migrate écrit woos.schema = 1 (absent ou ancien)', () => {
    const f = fake(); const s = createStore(() => f);
    s.migrate(); expect(f.m.get('woos.schema')).toBe('1');
    f.m.set('woos.schema', '0'); s.migrate(); expect(f.m.get('woos.schema')).toBe('1');
  });
  it('historique plafonné à 50, le plus récent en tête', () => {
    let h = [];
    for (let i = 0; i < 60; i++) h = addHistory(h, { date: String(i) });
    expect(h).toHaveLength(HISTORY_MAX);
    expect(h[0].date).toBe('59'); expect(h[49].date).toBe('10');
  });
});

describe('partie sauvegardée', () => {
  const LYRICS = 'une ligne secrete de paroles';
  const play = () => {
    let s = createGame({ players: ['A', 'B'], words: ['mot1', 'mot2'], now: 0 });
    s = step(s, { type: 'SUBMIT', title: 'Chanson', now: 1000 });
    return step(s, { type: 'RESULT', id: s.pending.id, status: 'valid', track: 'Chanson', artist: 'Art', line: LYRICS, now: 1500 });
  };
  it('aucune parole dans ce qui est écrit', () => {
    const f = fake(); const s = createStore(() => f);
    s.save('current', snapshotGame(play(), [], 2000));
    const raw = [...f.m.values()].join('|');
    expect(raw).not.toContain(LYRICS);
    expect(raw).toContain('Chanson');
  });
  it('le chrono est figé : deadline null, remainingMs = temps restant', () => {
    const g = createGame({ players: ['A'], words: ['x1'], now: 0 });
    const snap = snapshotGame(g, [], 10000).state;
    expect(snap.deadline).toBeNull();
    expect(snap.remainingMs).toBe(20000);
  });
  it('vérification interrompue : retour au tour, titre à renvoyer', () => {
    let g = createGame({ players: ['A'], words: ['x1'], now: 0 });
    g = step(g, { type: 'SUBMIT', title: 'T', now: 5000 });
    const snap = snapshotGame(g, [], 6000).state;
    expect(snap.phase).toBe('turn');
    expect(snap.pending).toBeNull();
    expect(snap.remainingMs).toBe(25000);
    const back = step(snap, { type: 'RESUME', now: 9000 });
    expect(back.deadline).toBe(34000);
  });
  it('l\'état sauvegardé survit à JSON', () => {
    const snap = snapshotGame(play(), [{ round: 1 }], 2000);
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
  });
});

describe('liste perso et divers', () => {
  const ok = Array.from({ length: 20 }, (_, i) => 'mot' + String.fromCharCode(97 + i));
  it('validateList : 20 mots valides', () => expect(validateList(ok)).toEqual([]));
  it('validateList : trop court, chiffre, doublon', () => {
    expect(validateList(ok.slice(0, 5)).length).toBe(1);
    expect(validateList([...ok, 'a1b']).length).toBeGreaterThan(0);
    expect(validateList([...ok, 'MOTA']).length).toBeGreaterThan(0);
  });
  it('dégradation fps : < 30 baisse d\'un cran, plafonnée', () => {
    expect(nextQuality(20, 0)).toBe(1);
    expect(nextQuality(20, 2)).toBe(2);
    expect(nextQuality(58, 0)).toBe(0);
  });
  it('i18n : mêmes clés en FR et EN', () => expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort()));
});
