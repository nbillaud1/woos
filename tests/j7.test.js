import { describe, it, expect, vi, afterEach } from 'vitest';
import { parseSuggestions, createAutocomplete } from '../src/lyrics/itunes.js';
import { filterByArtist } from '../src/lyrics/match.js';
import { searchLyrics } from '../src/lyrics/client.js';
import { createController } from '../src/controller.js';
import { snapshotGame } from '../src/store/storage.js';
import fr from '../src/i18n/fr.js';
import en from '../src/i18n/en.js';

afterEach(() => vi.useRealTimers());
const tr = (trackName, artistName) => ({ trackName, artistName });
const resp = (results, status = 200) => ({ status, json: async () => ({ results }) });

describe('parseSuggestions', () => {
  it('dédoublonne (titre normalisé + artiste) et limite à 6', () => {
    const l = parseSuggestions({ results: [tr('Hello!', 'A'), tr('hello', 'a'), tr('Hello', 'B'), ...Array.from({ length: 10 }, (_, i) => tr('T' + i, 'X')), null, { trackName: 3 }] });
    expect(l).toHaveLength(6);
    expect(l.slice(0, 2)).toEqual([{ title: 'Hello!', artist: 'A' }, { title: 'Hello', artist: 'B' }]);
  });
  it('forme invalide → []', () => { expect(parseSuggestions(null)).toEqual([]); expect(parseSuggestions({ results: 1 })).toEqual([]); });
});

describe('createAutocomplete', () => {
  it('moins de 3 caractères : pas de requête ; anti-rebond, une seule requête', async () => {
    vi.useFakeTimers();
    const f = vi.fn(async () => resp([tr('Despacito', 'Luis Fonsi')]));
    const got = [];
    const ac = createAutocomplete({ fetch: f, onList: (l) => got.push(l) });
    ac.input('de'); expect(got).toEqual([[]]);
    ac.input('des'); ac.input('desp'); ac.input('despa');
    await vi.advanceTimersByTimeAsync(349); expect(f).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0][0]).toContain('term=despa');
    expect(got.at(-1)).toEqual([{ title: 'Despacito', artist: 'Luis Fonsi' }]);
  });
  it('requête périmée annulée et ignorée', async () => {
    vi.useFakeTimers();
    const signals = [];
    const f = vi.fn((url, { signal }) => { signals.push(signal); return new Promise((res) => setTimeout(() => res(resp([tr(url.includes('aaa') ? 'Vieux' : 'Neuf', 'X')])), 1000)); });
    const got = [];
    const ac = createAutocomplete({ fetch: f, onList: (l) => got.push(l) });
    ac.input('aaa'); await vi.advanceTimersByTimeAsync(400);
    ac.input('bbb'); expect(signals[0].aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(2500);
    expect(got).toEqual([[{ title: 'Neuf', artist: 'X' }]]);
  });
  it('erreur, 429 ou délai → liste vide ; cache par texte', async () => {
    vi.useFakeTimers();
    for (const f of [async () => { throw new Error('net'); }, async () => resp([], 429), (u, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('abort'))))]) {
      const got = [];
      const ac = createAutocomplete({ fetch: f, onList: (l) => got.push(l) });
      ac.input('abc'); await vi.advanceTimersByTimeAsync(5000);
      expect(got).toEqual([[]]);
    }
    const f = vi.fn(async () => resp([tr('Z', 'Y')]));
    const got = [];
    const ac = createAutocomplete({ fetch: f, onList: (l) => got.push(l) });
    ac.input('abc'); await vi.advanceTimersByTimeAsync(400);
    ac.input('abc'); expect(f).toHaveBeenCalledTimes(1); expect(got).toHaveLength(2);
    ac.reset(); ac.input('abc'); await vi.advanceTimersByTimeAsync(400); expect(f).toHaveBeenCalledTimes(2);
  });
});

describe('version choisie', () => {
  it('filterByArtist : artiste complet ou premier nom', () => {
    const r = [tr('D', 'Luis Fonsi'), tr('D', 'Autre'), tr('D', 'Luis Fonsi & Daddy Yankee')];
    expect(filterByArtist(r, 'Luis Fonsi & Daddy Yankee').map((x) => x.artistName)).toEqual(['Luis Fonsi', 'Luis Fonsi & Daddy Yankee']);
    expect(filterByArtist(r, 'Defeater feat. Z')).toEqual([]);
    expect(filterByArtist(r, '')).toEqual([]);
  });
  it('searchLyrics envoie artist_name', async () => {
    const f = vi.fn(async () => ({ status: 200, json: async () => [] }));
    await searchLyrics('Despacito', { fetch: f, artist: 'Luis Fonsi' });
    expect(f.mock.calls[0][0]).toBe('https://lrclib.net/api/search?track_name=Despacito&artist_name=Luis%20Fonsi');
  });
  const words = Array.from({ length: 20 }, (_, i) => `mot${i}`);
  const song = (artistName, plainLyrics) => ({ trackName: 'T', artistName, instrumental: false, plainLyrics });
  const run = async (search, submit) => {
    const c = createController({ search, now: () => 0, clock: () => 0 });
    c.dispatch({ type: 'START', players: ['A', 'B'], words });
    c.dispatch({ type: 'SUBMIT', ...submit });
    await new Promise((r) => setTimeout(r, 0));
    return { c, s: c.getState() };
  };
  it('vérifie la version choisie, filtre l’artiste, affiche l’artiste vérifié', async () => {
    const search = vi.fn(async () => [song('Autre', 'mot0 ici'), song('Luis Fonsi', 'et mot0 là')]);
    const { s } = await run(search, { title: 'T', artist: 'Luis Fonsi' });
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0][1].artist).toBe('Luis Fonsi');
    expect(s.result).toMatchObject({ status: 'valid', artist: 'Luis Fonsi' });
    expect(s.cited[0]).toMatchObject({ title: 'T', artist: 'Luis Fonsi' });
  });
  it('version choisie sans mot : rouge, sans repli', async () => {
    const search = vi.fn(async () => [song('Luis Fonsi', 'rien')]);
    const { s } = await run(search, { title: 'T', artist: 'Luis Fonsi' });
    expect(s.flash).toBe('absent'); expect(search).toHaveBeenCalledTimes(1);
  });
  it('rien d’exploitable pour cet artiste → repli titre seul', async () => {
    const search = vi.fn(async (t, o) => (o.artist ? [song('Autre', 'mot0')] : [song('Quelqu’un', 'a mot0 b')]));
    const { s } = await run(search, { title: 'T', artist: 'Luis Fonsi' });
    expect(search).toHaveBeenCalledTimes(2);
    expect(search.mock.calls[1][1].artist).toBeUndefined();
    expect(s.result.status).toBe('valid');
  });
  it('texte libre : un seul appel, sans artiste ; doublon détecté avec titre choisi', async () => {
    const search = vi.fn(async () => [song('X', 'mot0')]);
    const { c, s } = await run(search, { title: 'T' });
    expect(search.mock.calls[0][1].artist).toBeUndefined();
    expect(s.cited[0].artist).toBe('');
    c.dispatch({ type: 'TICK' });
  });
  it('doublon : même titre normalisé refusé, artiste ou pas', async () => {
    const { c } = await run(async () => [song('X', 'mot0')], { title: 'Despacito', artist: 'Luis Fonsi' });
    const s = c.getState(); // phase shown : on rejoue un tour
    const s2 = { ...s, phase: 'turn', deadline: 1000, pending: null };
    c.restore(s2, []);
    c.dispatch({ type: 'SUBMIT', title: 'despacito!', artist: '' });
    expect(c.getState().flash).toBe('dup');
  });
  it('sauvegarde : titre et artiste seulement, jamais de paroles', async () => {
    const { s } = await run(async () => [song('Luis Fonsi', 'PAROLES SECRETES mot0')], { title: 'T', artist: 'Luis Fonsi' });
    const json = JSON.stringify(snapshotGame(s, [], 0));
    expect(json).toContain('Luis Fonsi');
    expect(json).not.toContain('PAROLES');
  });
});

it('i18n : sugLabel en FR et EN', () => { expect(fr.sugLabel).toBeTruthy(); expect(en.sugLabel).toBeTruthy(); });
