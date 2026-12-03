import { describe, it, expect } from 'vitest';
import { cleanThemeWords, fetchTheme } from '../src/words/theme.js';
import { createStore, roundsOr, stepRounds, shortInfo, themeOr, themeWordsOr, validSettings } from '../src/store/storage.js';

const links = (...w) => ({ parse: { links: w.map((x) => ({ ns: 0, '*': x })).concat([{ ns: 14, '*': 'Catégorie:x' }]) } });
const resp = (body, status = 200) => ({ status, json: async () => body });
const fakeFetch = (routes) => { const calls = []; const f = async (url) => { calls.push(url); for (const [k, v] of routes) if (url.includes(k)) return typeof v === 'function' ? v() : v; throw new Error('net'); }; f.calls = calls; return f; };

describe('cleanThemeWords', () => {
  it('filters as specified', () => {
    const raw = ['Atlantique', 'abyssal', 'alizé', 'PACS', 'mer', 'thésaurus', 'amour courtois', 'mi-mer', "l'eau", 'a1b', 'ab', 'houle', 'houle', 'Thesaurus', 'thesaurus'];
    expect(cleanThemeWords(raw, 'mer')).toEqual(['abyssal', 'alizé', 'houle']);
  });
  it('caps at 150, keeps order, tolerates junk', () => {
    const raw = Array.from({ length: 300 }, (_, i) => 'mot' + String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26)));
    expect(cleanThemeWords(raw, 'x')).toHaveLength(150);
    expect(cleanThemeWords([null, 5, undefined, 'bleu'], 'x')).toEqual(['bleu']);
    expect(cleanThemeWords(undefined, 'x')).toEqual([]);
  });
});

describe('fetchTheme', () => {
  it('FR: common words first, by Wiktionnaire page length (50 titles per call)', async () => {
    const many = Array.from({ length: 60 }, (_, i) => 'mot' + String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26)));
    const info = (url) => { const t = decodeURIComponent(url.split('titles=')[1]).split('|'); return resp({ query: { pages: t.map((x) => ({ title: x, length: x === 'motcb' ? 9000 : x === 'noctinaute' ? 600 : x === 'tomber' ? 46000 : 100 })) } }); };
    const f = async (url) => { f.calls.push(url); return url.includes('action=query') ? info(url) : resp(links('noctinaute', 'tomber', ...many)); }; f.calls = [];
    const out = await fetchTheme('nuit', 'fr', { fetch: f });
    expect(out.slice(0, 3)).toEqual(['tomber', 'motcb', 'noctinaute']);
    expect(out[3]).toBe('motaa'); // égalité : ordre d'origine
    expect(f.calls.filter((u) => u.includes('action=query'))).toHaveLength(2);
  });
  it('FR: page sizes unavailable -> thesaurus order kept', async () => {
    const f = async (url) => (url.includes('action=query') ? resp({}, 500) : resp(links('houle', 'galet')));
    expect(await fetchTheme('mer', 'fr', { fetch: f })).toEqual(['houle', 'galet']);
  });
  it('EN/ES: sorted by Datamuse frequency tag', async () => {
    const f = fakeFetch([['datamuse', resp([{ word: 'oceangoing', tags: ['adj', 'f:0.2'] }, { word: 'ocean', tags: ['n', 'f:45'] }, { word: 'brine' }])]]);
    expect(await fetchTheme('sea', 'en', { fetch: f })).toEqual(['ocean', 'oceangoing', 'brine']);
  });
  it('FR: Wiktionnaire first, no Datamuse call', async () => {
    const f = fakeFetch([['wiktionary', resp(links('Atlantique', 'houle', 'galet', 'mer'))]]);
    expect(await fetchTheme('mer', 'fr', { fetch: f })).toEqual(['houle', 'galet']);
    expect(f.calls).toHaveLength(2); // thésaurus + tailles des pages
    expect(f.calls.some((u) => u.includes('datamuse'))).toBe(false);
    expect(f.calls[0]).toContain('Th%C3%A9saurus%3Amer%2Ffran%C3%A7ais');
    expect(f.calls[0]).toContain('redirects=1');
    expect(f.calls[0]).toContain('origin=*');
  });
  it('FR: tries lowercase, then Datamuse v=fr when missing', async () => {
    const f = fakeFetch([['wiktionary', resp({ error: { code: 'missingtitle' } })], ['datamuse', resp([{ word: 'océan' }, { word: 'amour courtois' }, { word: 'vague' }])]]);
    expect(await fetchTheme('Mer', 'fr', { fetch: f })).toEqual(['océan', 'vague']);
    expect(f.calls).toHaveLength(3);
    expect(f.calls[1]).toContain('Th%C3%A9saurus%3Amer');
    expect(f.calls[2]).toContain('ml=Mer&max=100&md=f&v=fr');
  });
  it('FR: Datamuse fallback on HTTP error', async () => {
    const f = fakeFetch([['wiktionary', resp({}, 500)], ['datamuse', resp([{ word: 'nuit' }, { word: 'lune' }])]]);
    expect(await fetchTheme('sombre', 'fr', { fetch: f })).toEqual(['nuit', 'lune']);
  });
  it('EN and ES use Datamuse only, with the right params', async () => {
    const f = fakeFetch([['datamuse', resp([{ word: 'ocean' }])]]);
    await fetchTheme('sea', 'en', { fetch: f }); await fetchTheme('fiesta', 'es', { fetch: f });
    expect(f.calls[0]).toBe('https://api.datamuse.com/words?ml=sea&max=100&md=f');
    expect(f.calls[1]).toBe('https://api.datamuse.com/words?ml=fiesta&max=100&md=f&v=es');
    expect(f.calls.some((u) => u.includes('wiktionary'))).toBe(false);
  });
  it('errors, bad shape, empty word → []', async () => {
    expect(await fetchTheme('sea', 'en', { fetch: fakeFetch([]) })).toEqual([]);
    expect(await fetchTheme('sea', 'en', { fetch: fakeFetch([['datamuse', resp({ no: 1 })]]) })).toEqual([]);
    expect(await fetchTheme('  ', 'en', { fetch: fakeFetch([]) })).toEqual([]);
  });
  it('timeout and abort → []', async () => {
    const hang = () => new Promise(() => {});
    expect(await fetchTheme('sea', 'en', { fetch: fakeFetch([['datamuse', hang]]), timeoutMs: 20 })).toEqual([]);
    const ctl = new AbortController(); ctl.abort();
    expect(await fetchTheme('sea', 'en', { fetch: fakeFetch([['datamuse', resp([{ word: 'ocean' }])]]), signal: ctl.signal })).toEqual([]);
  });
});

describe('réglages J9', () => {
  it('roundsOr 5-30', () => {
    for (const v of [5, 13, 20, 30, 10]) expect(roundsOr(v)).toBe(v);
    for (const v of [4, 31, 12.5, '10', null, undefined]) expect(roundsOr(v)).toBe(20);
  });
  it('stepRounds snaps to multiples of 5', () => {
    expect([stepRounds(13, 1), stepRounds(13, -1), stepRounds(20, 1), stepRounds(20, -1)]).toEqual([15, 10, 25, 15]);
    expect([stepRounds(30, 1), stepRounds(5, -1), stepRounds(7, -1)]).toEqual([30, 5, 5]);
  });
  it('shortInfo: "Jouer en N tours" only for 5 ≤ N < rounds', () => {
    expect(shortInfo(12, 20)).toEqual({ short: true, fit: 12 });
    expect(shortInfo(5, 20).fit).toBe(5);
    expect(shortInfo(4, 20)).toEqual({ short: true, fit: 0 });
    expect(shortInfo(20, 20)).toEqual({ short: false, fit: 0 });
    expect(shortInfo(0, 5)).toEqual({ short: true, fit: 0 });
  });
  it('theme saved and restored; invalid falls back', () => {
    const mem = {}; const ls = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: (k) => { delete mem[k]; } };
    const st = createStore(() => ls);
    st.save('settings', { players: ['A'], source: { type: 'theme', id: 'mer' }, themeWords: ['houle', 'galet'] });
    const v = st.load('settings', null, validSettings);
    expect([v.source, themeOr(v.source.id), themeWordsOr(v.themeWords)]).toEqual([{ type: 'theme', id: 'mer' }, 'mer', ['houle', 'galet']]);
    expect(themeWordsOr([1, 'a', 'a', '', null, 'b'])).toEqual(['a', 'b']);
    expect(themeWordsOr(Array.from({ length: 200 }, (_, i) => 'w' + i))).toHaveLength(150);
    expect([themeOr(5), themeWordsOr('x')]).toEqual(['', []]);
    mem['woos.v1.settings'] = JSON.stringify({ players: ['A'], source: 'oops' });
    expect(st.load('settings', null, validSettings)).toBe(null);
  });
});
