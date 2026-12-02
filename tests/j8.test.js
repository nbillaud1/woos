import { describe, it, expect, vi, afterEach } from 'vitest';
import { jsonp, parseDeezer, searchDeezer, dedupeCandidates, selectBest } from '../src/lyrics/deezer.js';
import { createSuggester } from '../src/lyrics/suggest.js';

const fakeDoc = () => {
  const scripts = [];
  return { scripts, head: { appendChild: (s) => scripts.push(s) }, createElement: () => ({ remove() { this.removed = true; } }) };
};
const R = (t, a, lyrics) => ({ trackName: t, artistName: a, plainLyrics: lyrics });

describe('jsonp', () => {
  afterEach(() => vi.useRealTimers());
  it('succès : données rendues, callback et script retirés', async () => {
    const doc = fakeDoc(), win = {};
    const p = jsonp('https://x/?q=a', { doc, win });
    const name = Object.keys(win)[0];
    expect(doc.scripts[0].src).toContain(`callback=${name}`);
    win[name]({ data: [] });
    expect(await p).toEqual({ data: [] });
    expect(win).toEqual({}); expect(doc.scripts[0].removed).toBe(true);
  });
  it('erreur : null, rien ne reste', async () => {
    const doc = fakeDoc(), win = {};
    const p = jsonp('https://x/?q=a', { doc, win }); doc.scripts[0].onerror();
    expect(await p).toBeNull(); expect(win).toEqual({}); expect(doc.scripts[0].removed).toBe(true);
  });
  it('délai : null, rien ne reste', async () => {
    vi.useFakeTimers();
    const doc = fakeDoc(), win = {};
    const p = jsonp('https://x/?q=a', { doc, win, timeoutMs: 4000 });
    vi.advanceTimersByTime(4000);
    expect(await p).toBeNull(); expect(doc.scripts[0].removed).toBe(true);
    const [late] = Object.values(win); late({ data: [] }); expect(win).toEqual({}); // réponse tardive : pas d'erreur, rien ne reste
  });
  it('abandon : null, rien ne reste', async () => {
    const doc = fakeDoc(), win = {}, c = new AbortController();
    const p = jsonp('https://x/?q=a', { doc, win, signal: c.signal }); c.abort();
    expect(await p).toBeNull(); expect(doc.scripts[0].removed).toBe(true);
    const [late] = Object.values(win); late({ data: [] }); expect(win).toEqual({}); // réponse tardive : pas d'erreur, rien ne reste
  });
  it('pas de document : null', async () => { expect(await jsonp('u', { doc: null })).toBeNull(); });
});

describe('parseDeezer / candidats', () => {
  it('tri par rang décroissant, parsing défensif', () => {
    const l = parseDeezer({ data: [{ title: 'B', artist: { name: 'x' }, rank: 5 }, null, { title: 'A', artist: { name: 'y' }, rank: 9 }, { title: 'C' }] });
    expect(l.map((c) => c.title)).toEqual(['A', 'B']);
    expect(parseDeezer(null)).toEqual([]);
  });
  it('searchDeezer passe par le loader injecté', async () => {
    const loader = vi.fn(async () => ({ data: [{ title: 'T', artist: { name: 'A' }, rank: 1 }] }));
    expect(await searchDeezer('nuit', { loader })).toEqual([{ title: 'T', artist: 'A', rank: 1 }]);
    expect(loader.mock.calls[0][0]).toContain('api.deezer.com/search/track?q=nuit&order=RANKING');
  });
  it('titres déjà cités écartés (normalisés) et doublons retirés', () => {
    const l = dedupeCandidates([{ title: 'Nuit!', artist: 'a' }, { title: 'Jour', artist: 'b' }, { title: 'jour', artist: 'B' }], ['nuit']);
    expect(l).toEqual([{ title: 'Jour', artist: 'b' }]);
  });
});

describe('selectBest', () => {
  it('le mieux classé valide gagne même si un moins bien classé répond avant', async () => {
    const c = [{ n: 1 }, { n: 2 }, { n: 3 }];
    const verify = (x) => new Promise((r) => setTimeout(() => r(x.n === 1 ? null : x), x.n === 2 ? 30 : 0));
    expect(await selectBest(c, verify)).toEqual({ n: 2 });
  });
  it('lots : passe au lot suivant si aucun valide', async () => {
    const verify = vi.fn(async (x) => (x === 7 ? x : null));
    expect(await selectBest([1, 2, 3, 4, 5, 6, 7, 8], verify, { batch: 3 })).toBe(7);
    expect(verify).toHaveBeenCalledTimes(8);
  });
  it('rien de valide → null ; erreur d’une vérification ignorée', async () => {
    expect(await selectBest([1, 2], async (x) => { if (x === 1) throw new Error('x'); return null; })).toBeNull();
  });
});

describe('createSuggester J8', () => {
  const dz = async () => [{ title: 'Low word', artist: 'L' }, { title: 'Top word', artist: 'T' }];
  const search = async (t, o) => (o.param === 'track_name' ? [R(t, o.artist, t === 'Top word' ? 'a word b' : 'nothing')] : [R('Q', 'QA', 'word')]);
  it('Deezer : le plus connu valide', async () => {
    const got = vi.fn(); await createSuggester(search, { sources: [dz] }).start('word', [], got);
    expect(got).toHaveBeenCalledWith({ title: 'Top word', artist: 'T', line: 'a word b' });
  });
  it('titre déjà cité sauté', async () => {
    const got = vi.fn(); await createSuggester(search, { sources: [dz] }).start('word', ['top word'], got);
    expect(got).toHaveBeenCalledWith({ title: 'Q', artist: 'QA', line: 'word' }); // retombe sur LRCLIB q
  });
  it('chaîne Deezer vide → iTunes', async () => {
    const got = vi.fn(); await createSuggester(search, { sources: [async () => [], dz] }).start('word', [], got);
    expect(got.mock.calls[0][0].title).toBe('Top word');
  });
  it('tout vide → LRCLIB q', async () => {
    const got = vi.fn(); await createSuggester(search, { sources: [async () => [], async () => []] }).start('word', [], got);
    expect(got.mock.calls[0][0].title).toBe('Q');
  });
  it('peu d’appels LRCLIB : titres sans le mot ignorés, 3 vérifications au plus (429 vu avec 25)', async () => {
    const many = async () => [...Array(25)].map((_, i) => ({ title: i % 2 ? `Secret ${i}` : `word ${i}`, artist: `A${i}` }));
    const s2 = vi.fn(async (t, o) => (o.param === 'q' ? [] : [R(t, o.artist, 'nothing')]));
    await createSuggester(s2, { sources: [many] }).start('word', [], () => {});
    expect(s2.mock.calls.filter(([, o]) => o.param === 'track_name').length).toBe(3);
    expect(s2.mock.calls.some(([t]) => t.startsWith('Secret'))).toBe(false);
  });
  it('déjà dans les résultats LRCLIB q : aucun appel de plus', async () => {
    const s3 = vi.fn(async (t, o) => (o.param === 'q' ? [R('Low word', 'L', 'x'), R('Top word', 'T', 'a word b')] : []));
    const got = vi.fn(); await createSuggester(s3, { sources: [dz] }).start('word', [], got);
    expect(got.mock.calls[0][0].title).toBe('Top word'); expect(s3).toHaveBeenCalledTimes(1);
  });
  it('budget dépassé → null', async () => {
    const slow = (t, o) => new Promise(() => {});
    const got = vi.fn(); await createSuggester(slow, { sources: [dz], budgetMs: 20 }).start('word', [], got).catch(() => {});
    expect(got).toHaveBeenCalledWith(null);
  });
  it('cancel : réponse ignorée', async () => {
    const s = createSuggester(search, { sources: [dz] }); const got = vi.fn();
    const p = s.start('word', [], got); s.cancel(); await p; expect(got).not.toHaveBeenCalled();
  });
});
