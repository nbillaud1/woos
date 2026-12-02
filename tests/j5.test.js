import { describe, it, expect, vi } from 'vitest';
import { pickSuggestion } from '../src/lyrics/match.js';
import { searchLyrics } from '../src/lyrics/client.js';
import { createSuggester } from '../src/lyrics/suggest.js';

const R = (trackName, plainLyrics, extra = {}) => ({ trackName, artistName: 'A', plainLyrics, ...extra });

describe('pickSuggestion', () => {
  it('ne garde que le mot exact', () => {
    const r = [R('Un', 'windows are open'), R('Deux', 'a window\nopen')];
    expect(pickSuggestion(r, 'window')).toEqual({ title: 'Deux', artist: 'A', line: 'a window' });
  });
  it('saute les titres déjà cités (casse, accents)', () => {
    const r = [R('Été Brûlant', 'été feu'), R('Autre', 'été feu')];
    expect(pickSuggestion(r, 'été', ['ete brulant!']).title).toBe('Autre');
  });
  it('vide, erreur, instrumental → null', () => {
    expect(pickSuggestion([], 'x')).toBeNull();
    expect(pickSuggestion(undefined, 'x')).toBeNull();
    expect(pickSuggestion([R('A', 'x', { instrumental: true }), R('B', null)], 'x')).toBeNull();
  });
  it('ne renvoie que titre, artiste, ligne', () => {
    expect(Object.keys(pickSuggestion([R('A', 'l1\nx y\nl3')], 'x')).sort()).toEqual(['artist', 'line', 'title']);
  });
});

describe('searchLyrics param q', () => {
  it('utilise search?q=', async () => {
    const f = vi.fn(async () => ({ status: 200, json: async () => [] }));
    await searchLyrics('amour', { fetch: f, param: 'q' });
    expect(f.mock.calls[0][0]).toBe('https://lrclib.net/api/search?q=amour');
  });
});

describe('createSuggester', () => {
  it('rend la suggestion', async () => {
    const got = vi.fn();
    await createSuggester(async () => [R('T', 'my word')]).start('word', [], got);
    expect(got).toHaveBeenCalledWith({ title: 'T', artist: 'A', line: 'my word' });
  });
  it('réponse tardive après cancel (tour suivant) ignorée', async () => {
    let release; const gate = new Promise((r) => (release = r));
    const s = createSuggester(async () => { await gate; return [R('T', 'word')]; });
    const got = vi.fn(); const p = s.start('word', [], got);
    s.cancel(); release(); await p;
    expect(got).not.toHaveBeenCalled();
  });
  it('un nouveau start remplace l’ancien', async () => {
    const s = createSuggester(async (w) => [R(w, 'a b')]);
    const a = vi.fn(), b = vi.fn();
    const pa = s.start('a', [], a); const pb = s.start('b', [], b); await Promise.all([pa, pb]);
    expect(a).not.toHaveBeenCalled(); expect(b).toHaveBeenCalled();
  });
  it('erreur de recherche ([]) → null', async () => {
    const got = vi.fn(); await createSuggester(async () => []).start('w', [], got);
    expect(got).toHaveBeenCalledWith(null);
  });
  it('rien n’est persisté', async () => {
    const set = vi.fn(); vi.stubGlobal('localStorage', { setItem: set });
    await createSuggester(async () => [R('T', 'word')]).start('word', [], () => {});
    expect(set).not.toHaveBeenCalled(); vi.unstubAllGlobals();
  });
});
