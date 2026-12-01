import { describe, it, expect, vi, afterEach } from 'vitest';
import { findLine, verdict, normalizeTitle } from '../src/lyrics/match.js';
import { searchLyrics } from '../src/lyrics/client.js';

// Paroles inventées pour les tests
const L = (s) => s.join('\n');

describe('findLine', () => {
  it("FR : « l'amour » contient amour", () => expect(findLine("Je cherche l'amour\nailleurs", 'amour')).toBe("Je cherche l'amour"));
  it('FR : « amoureux » ne contient pas amour', () => expect(findLine('Il est amoureux', 'amour')).toBeNull());
  it('FR : été trouvé, ete refusé (accents conservés)', () => {
    expect(findLine('Un bel été sans fin', 'été')).toBe('Un bel été sans fin');
    expect(findLine('Un bel été sans fin', 'ete')).toBeNull();
  });
  it('FR : été en NFD correspond à été en NFC', () => expect(findLine('un e\u0301te\u0301 doux', '\u00e9t\u00e9')).not.toBeNull());
  it('EN : night / nights, casse ignorée', () => {
    expect(findLine('Dancing all NIGHT long', 'night')).not.toBeNull();
    expect(findLine('Nights are long', 'night')).toBeNull();
  });
  it('ES : corazón trouvé, corazon refusé', () => {
    expect(findLine('Mi corazón late', 'corazón')).not.toBeNull();
    expect(findLine('Mi corazón late', 'corazon')).toBeNull();
  });
  it('ES : « ¿dónde » contient dónde', () => expect(findLine('¿dónde estás?', 'dónde')).toBe('¿dónde estás?'));
  it('retourne la première ligne trouvée', () => expect(findLine(L(['rien', 'nuit un', 'nuit deux']), 'nuit')).toBe('nuit un'));
  it('caractères spéciaux du mot échappés', () => expect(findLine('a b', 'a.b')).toBeNull());
  it('entrée vide → null', () => {
    expect(findLine('', 'x')).toBeNull();
    expect(findLine('x', '')).toBeNull();
  });
});

describe('verdict', () => {
  const song = (plainLyrics, extra = {}) => ({ trackName: 'T', artistName: 'A', instrumental: false, plainLyrics, ...extra });
  it('[] → unknown', () => expect(verdict([], 'nuit').status).toBe('unknown'));
  it('non-tableau → unknown', () => expect(verdict(null, 'nuit').status).toBe('unknown'));
  it('instrumental et paroles vides ignorés → unknown', () =>
    expect(verdict([song('nuit', { instrumental: true }), song(''), song(null)], 'nuit').status).toBe('unknown'));
  it('paroles sans le mot → invalid', () => expect(verdict([song('jour')], 'nuit').status).toBe('invalid'));
  it('ligne trouvée → valid avec titre, artiste, ligne', () =>
    expect(verdict([song('jour'), song('la nuit tombe')], 'nuit')).toEqual({ status: 'valid', track: 'T', artist: 'A', line: 'la nuit tombe' }));
  it('un seul résultat contenant le mot suffit', () => expect(verdict([song('x'), song('y'), song('nuit')], 'nuit').status).toBe('valid'));
});

describe('normalizeTitle', () => {
  it('casse et ponctuation', () => expect(normalizeTitle('Night Fever')).toBe(normalizeTitle('  night   fever! ')));
  it('accents retirés', () => expect(normalizeTitle('Été')).toBe('ete'));
  it('titre vide ou ponctuation seule → vide', () => expect(normalizeTitle('?!')).toBe(''));
});

describe('searchLyrics', () => {
  afterEach(() => vi.useRealTimers());
  const res = (status, body) => ({ status, json: async () => body });
  it('200 → tableau, URL encodée, no-store', async () => {
    const f = vi.fn(async () => res(200, [{ trackName: 'x' }]));
    expect(await searchLyrics('Été & co', { fetch: f })).toEqual([{ trackName: 'x' }]);
    expect(f.mock.calls[0][0]).toBe('https://lrclib.net/api/search?track_name=%C3%89t%C3%A9%20%26%20co');
    expect(f.mock.calls[0][1].cache).toBe('no-store');
  });
  it('HTTP 500 → []', async () => expect(await searchLyrics('x', { fetch: async () => res(500, []) })).toEqual([]));
  it('erreur réseau → []', async () => expect(await searchLyrics('x', { fetch: async () => { throw new TypeError('net'); } })).toEqual([]));
  it('JSON invalide ou non-tableau → []', async () => {
    expect(await searchLyrics('x', { fetch: async () => ({ status: 200, json: async () => { throw new SyntaxError(); } }) })).toEqual([]);
    expect(await searchLyrics('x', { fetch: async () => res(200, { a: 1 }) })).toEqual([]);
  });
  it('délai de 5 s dépassé → [] et la requête est annulée', async () => {
    vi.useFakeTimers();
    let sig;
    const f = (_u, o) => { sig = o.signal; return new Promise(() => {}); };
    const p = searchLyrics('x', { fetch: f });
    await vi.advanceTimersByTimeAsync(4999);
    expect(sig.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect(await p).toEqual([]);
    expect(sig.aborted).toBe(true);
  });
  it('signal externe déjà annulé → [] sans appel réseau', async () => {
    const c = new AbortController();
    c.abort();
    const f = vi.fn();
    expect(await searchLyrics('x', { fetch: f, signal: c.signal })).toEqual([]);
    expect(f).not.toHaveBeenCalled();
  });
});
